import os
import random
import json
import numpy as np
from datetime import datetime
from backend.supabase_client import supabase

# --- HELPERS ---

def log(msg):
    with open("logic.log", "a", encoding="utf-8") as f:
        f.write(f"{datetime.now()} - {msg}\n")

def cosine_similarity(vec_a, vec_b):
    norm_a = np.linalg.norm(vec_a)
    norm_b = np.linalg.norm(vec_b)
    if norm_a == 0 or norm_b == 0: return 0.0
    return np.dot(vec_a, vec_b) / (norm_a * norm_b)

# --- PHASE 1: CHAOS ENGINE (EXPLORATION) ---

def get_chaos_feed(limit=50, exclude_ids=None, genres_filter=None):
    """
    Cold Start / Discovery: Returns a perfectly balanced mix of available genres.
    """
    print("PHASE 1: Generating Chaos Feed...")
    feed = []
    seen = set(exclude_ids) if exclude_ids else set()
    
    try:
        # Fetch content, optionally filtering by genre, ensuring image_url is fetched
        query = supabase.table('content').select('content_id, title, description, url, image_url, sport')
        if genres_filter and len(genres_filter) > 0:
            query = query.in_('sport', genres_filter)
            
        res = query.execute()
        all_items = res.data or []
        
        if len(all_items) == 0:
            raise Exception("Database is empty or unreachable. Forcing fallback.")
        
        # Bucket by genre
        buckets = {}
        for item in all_items:
            if item['content_id'] in seen: continue
            g = item.get('sport', 'General')
            if g not in buckets: buckets[g] = []
            buckets[g].append(item)
            
        # Shuffle buckets for unpredictability
        for g in buckets: random.shuffle(buckets[g])
        
        available_genres = list(buckets.keys())
        
        # Round Robin selection
        while len(feed) < limit and available_genres:
            for g in list(available_genres):
                if len(feed) >= limit: break
                
                if buckets[g]:
                    item = buckets[g].pop(0)
                    item['source_label'] = f"Discovery: {g} 🌌"
                    feed.append(item)
                    seen.add(item['content_id'])
                else:
                    available_genres.remove(g)
                    
        # Final shuffle so it's not strictly 1-2-3-1-2-3
        random.shuffle(feed)
        
    except Exception as e:
        print(f"Chaos Error: {e}")
        return []

    return feed

# --- PHASE 2: YOUTUBE-STYLE (PERSONALIZATION) ---

def get_youtube_feed(user_id, session_likes, limit=50, exclude_ids=None, genres_filter=None):
    """
    Personalized Feed: Computes a recency-weighted User Profile Vector from session likes,
    scores candidates via Cosine Similarity, and injects randomness.
    """
    print(f"PHASE 2: Generating Personalized Feed for user: {user_id}")
    feed = []
    seen = set(exclude_ids) if exclude_ids else set()
    
    try:
        # 1. Build the Recency-Weighted User Profile Vector
        # Cap to most recent 10 to keep vectors relevant, ordered oldest -> newest
        liked_ids = session_likes[-10:] if len(session_likes) > 10 else session_likes
        
        # Optimize Network Payload: Only fetch exactly what we need
        liked_res = supabase.table('content').select('content_id, embedding').in_('content_id', liked_ids).execute()
        
        # Map them by ID to preserve chronological order
        vec_map = {}
        for item in (liked_res.data or []):
            emb = item.get('embedding')
            if emb:
                vec_map[item['content_id']] = np.array(json.loads(emb) if isinstance(emb, str) else emb)
                
        vectors = []
        weights = []
        
        for i, cid in enumerate(liked_ids):
            if cid in vec_map:
                vectors.append(vec_map[cid])
                # Exponential decay weighting: most recent (last item) gets highest weight.
                weight = 0.5 ** (len(liked_ids) - 1 - i)
                weights.append(weight)
                
        if not vectors:
            # Fallback if no valid embeddings found
            return get_chaos_feed(limit, exclude_ids, genres_filter)
            
        # The true YouTube-style "Taste Profile" recency-weighted average
        user_vector = np.average(vectors, axis=0, weights=weights)
        
        # 2. Candidate Generation
        # Optimize Network Payload: Only fetch exactly what we need for vectors and frontend UI
        query = supabase.table('content').select('content_id, title, description, url, image_url, sport, type, embedding')
        if genres_filter and len(genres_filter) > 0:
            query = query.in_('sport', genres_filter)
            
        all_res = query.execute()
        candidates = all_res.data or []
        
        scored_candidates = []
        for item in candidates:
            if item['content_id'] in seen: continue
            emb = item.get('embedding')
            if not emb: continue
            
            # Fast parse
            c_vec = np.array(json.loads(emb) if isinstance(emb, str) else emb)
            sim = cosine_similarity(user_vector, c_vec)
            
            # Save score
            item['base_score'] = int(sim * 100)
            scored_candidates.append(item)
            
        if not scored_candidates:
            print("No valid candidates found for personalization. Falling back to chaos.")
            return get_chaos_feed(limit, exclude_ids, genres_filter)
            
        # 3. Ranking & Exploration Injection
        # Sort by similarity
        scored_candidates.sort(key=lambda x: x['base_score'], reverse=True)
        
        # Top 80% are Exploitation (Best Matches)
        exploitation_count = int(limit * 0.8)
        
        # Bottom pool for Exploration (Random Injection to burst filter bubbles)
        # We take the rest of the candidates and shuffle them to pick random ones.
        best_matches = scored_candidates[:exploitation_count]
        remaining = scored_candidates[exploitation_count:]
        random.shuffle(remaining)
        exploration_matches = remaining[:(limit - len(best_matches))]
        
        # Assemble and label
        for item in best_matches:
            item['source_label'] = f"For You: {item.get('sport')} ({item['base_score']}%)"
            if 'embedding' in item: del item['embedding']
            feed.append(item)
            
        for item in exploration_matches:
            item['source_label'] = f"Explore: {item.get('sport')} ⚡"
            if 'embedding' in item: del item['embedding']
            feed.append(item)
            
        # Shuffle the final feed so exploration items are interspersed
        random.shuffle(feed)
        
    except Exception as e:
        print(f"Phase 2 Error: {e}")
        return get_chaos_feed(limit, exclude_ids, genres_filter)
        
    return feed

# --- ROUTER ---

def get_recommendations(user_id, limit=50, exclude_ids=None, genres=None, session_likes=None):
    excludes = []
    if exclude_ids:
        excludes = [id.strip() for id in exclude_ids.split(',')]
        
    genres_filter = []
    if genres:
        genres_filter = [g.strip() for g in genres.split(',')]
        
    try:
        session_likes_list = []
        if session_likes:
            session_likes_list = [id.strip() for id in session_likes.split(',')]
            
        # Fast route: Skip fetching heavy embedding data if Phase 1 (No Session Likes)
        if len(session_likes_list) == 0:
            return {
                "feed": get_chaos_feed(limit, excludes, genres_filter),
                "vortex_status": "Phase 1 Active: True Balanced Discovery Mix."
            }

        return {
            "feed": get_youtube_feed(user_id, session_likes_list, limit, excludes, genres_filter),
            "vortex_status": f"Phase 2 Active: Personalized Feed (Recency-Weighted)."
        }
            
    except Exception as e:
        print(f"Router Error: {e}")
        return {
            "feed": get_chaos_feed(limit, excludes, genres_filter),
            "vortex_status": "Phase 1 Active (Fallback)."
        }

def get_liked_videos(user_id):
    """
    Returns a distinct list of all items a user has 'liked', newest first.
    Includes the image_url to ensure thumbnails load.
    """
    try:
        # Get all distinct liked content_ids for user
        events_res = supabase.table('events').select('content_id').eq('user_id', user_id).eq('action', 'like').order('timestamp', desc=True).execute()
        liked_ids = []
        for e in (events_res.data or []):
            if e['content_id'] not in liked_ids:
                liked_ids.append(e['content_id'])
                
        if not liked_ids:
            return []
            
        # Batch fetch content details including image_url
        content_res = supabase.table('content').select('content_id, title, description, url, image_url, sport').in_('content_id', liked_ids).execute()
        
        # Map by id for quick lookup
        content_map = {item['content_id']: item for item in (content_res.data or [])}
        
        liked_feed = []
        # Re-build feed in the order they were liked
        for cid in liked_ids:
            if cid in content_map:
                item = content_map[cid]
                item['source_label'] = "Liked History 🖤"
                liked_feed.append(item)
                
        return liked_feed
    except Exception as e:
        print(f"Liked Videos Error: {e}")
        return []

# --- STUBS FOR MAIN.PY COMPATIBILITY ---
def get_time_context(): return 'day'
def update_user_dynamic(user_id): pass
def calculate_user_stats(user_id, session_likes=None):
    try:
        session_likes_list = []
        if session_likes:
            session_likes_list = [id.strip() for id in session_likes.split(',')]
            
        num_likes = len(session_likes_list)
        
        # 1. Engagement Level logic
        if num_likes <= 2:
            engagement_level = "Low"
        elif num_likes <= 6:
            engagement_level = "Medium"
        else:
            engagement_level = "High"
            
        # 2. Active Interest logic
        if num_likes == 0:
            active_interest = "Exploring"
        else:
            # Fetch content to get genres for session likes
            content_res = supabase.table('content').select('sport').in_('content_id', session_likes_list).execute()
            
            genre_counts = {}
            for c in (content_res.data or []):
                g = c.get('sport', 'General')
                genre_counts[g] = genre_counts.get(g, 0) + 1
                
            if not genre_counts:
                active_interest = "Exploring"
            else:
                top_genres = sorted(genre_counts.items(), key=lambda x: x[1], reverse=True)
                active_interest = top_genres[0][0]

        return {
            "engagement": engagement_level,
            "active_interest": active_interest
        }
    except Exception as e:
        print(f"Stats Error: {e}")
        return {"engagement": "Low", "active_interest": "Exploring"}