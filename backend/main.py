from fastapi import FastAPI, HTTPException, BackgroundTasks, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from backend.logic import get_recommendations, get_time_context, update_user_dynamic
from backend.supabase_client import supabase

from fastapi.staticfiles import StaticFiles
import os

app = FastAPI()

# 🛑 STRICT NO-CACHE MIDDLEWARE (Forces browser to pull fresh HTML/JS/CSS)
@app.middleware("http")
async def add_no_cache_header(request: Request, call_next):
    response = await call_next(request)
    response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, max-age=0"
    response.headers["Pragma"] = "no-cache"
    response.headers["Expires"] = "0"
    return response

# Mount Assets Directory
# This makes: backend/../frontend/assets available at /assets
assets_path = os.path.join(os.path.dirname(__file__), '..', 'frontend', 'assets')
app.mount("/assets", StaticFiles(directory=assets_path), name="assets")

# Enable CORS for local frontend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

class Event(BaseModel):
    user_id: str
    content_id: str
    action: str # 'watch', 'skip', 'like'

@app.get("/recommend/{user_id}")
def recommend(user_id: str, limit: int = 50, exclude: str = None, genres: str = None, session_likes: str = None):
    # 'exclude' is a comma-separated string of content_ids from frontend
    # 'genres' is a comma-separated string of selected filters (e.g. "Psychology,Space/Physics")
    # 'session_likes' contains content_ids the user liked during this specific browser session.
    recommendations = get_recommendations(user_id, limit=limit, exclude_ids=exclude, genres=genres, session_likes=session_likes)
    return {"user_id": user_id, "recommendations": recommendations}

@app.get("/liked/{user_id}")
def get_liked_feed(user_id: str):
    from backend.logic import get_liked_videos
    liked_videos = get_liked_videos(user_id)
    return {"user_id": user_id, "liked_videos": liked_videos}

@app.get("/liked_ids/{user_id}")
def get_lifetime_likes(user_id: str):
    # Returns only a flat list of IDs for UI persistence
    res = supabase.table('events').select('content_id').eq('user_id', user_id).eq('action', 'like').execute()
    ids = [e['content_id'] for e in (res.data or [])]
    return {"liked_ids": ids}

@app.post("/event")
def track_event(event: Event, background_tasks: BackgroundTasks):
    # Log to DB (Still synchronous to ensure data integrity before return, but fast)
    data = {
        "user_id": event.user_id,
        "content_id": event.content_id,
        "action": event.action
        # "context_time_of_day": get_time_context() # Removed to prevent Schema Error (Column missing)
    }
    supabase.table('events').insert(data).execute()
    
    # Trigger Dynamic Profile Update in Background if 'watch'
    if event.action == 'watch':
        background_tasks.add_task(update_user_dynamic, event.user_id)
        
    return {"status": "success", "logged": event}

@app.get("/stats/{user_id}")
def get_stats(user_id: str, session_likes: str = None):
    from backend.logic import calculate_user_stats
    stats = calculate_user_stats(user_id, session_likes)
    return stats

# Serve Frontend (Must be last to avoid catching API routes)
from fastapi.staticfiles import StaticFiles
import os

# Ensure we're pointing to the right directory relative to where uvicorn is run
# Assuming run from project root
frontend_path = "frontend"
if os.path.exists(frontend_path):
    app.mount("/", StaticFiles(directory=frontend_path, html=True), name="frontend")
else:
    print(f"Warning: Frontend directory '{frontend_path}' not found.")
