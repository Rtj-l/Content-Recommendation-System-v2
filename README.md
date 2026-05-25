# AFEE | Adaptive Fan Experience 🌌
### Content Emotion Recommendation System (V2)

A state-of-the-art, fully personalized content discovery system that adapts in real-time to user signals, powered by a fast, recency-weighted recommendation engine.

---

## ✨ Features
1. **Hybrid Recommendation Core (`logic.py`)**:
   - **Phase 1: Chaos Engine (Discovery Mix)**: Used during cold starts or to burst filter bubbles. Returns a perfectly balanced round-robin mix of genres (Psychology, Space/Physics, Deep History, Philosophy, Advanced Tech).
   - **Phase 2: Taste Profile (Personalization)**: Dynamically builds a Taste Profile Vector from a user's recent session likes using **exponential decay recency weighting** and ranks recommendations using **Cosine Similarity** matching on candidate embeddings.
2. **Interactive Future Slice UI**:
   - Staging interaction cards (like, skip, watch).
   - Instant visual update via a **Future Slice trigger** that wipes future items and re-fetches tailored recommendations instantly upon liking or buying.
3. **Neuro Analytics HUD**:
   - Live sliding HUD sidebar showing real-time feedback on user **Engagement Level** and **Active Interest**.
4. **Mock Database Adapter**:
   - Intercepts Supabase query patterns and routes them directly to a local, high-performance SQLite database (`local_vortex.db`), making it robust and easy to run locally.

---

## 🛠️ Tech Stack
- **Backend**: FastAPI, Uvicorn, SQLite, NumPy
- **Frontend**: HTML5, Vanilla JavaScript, Vanilla CSS (Futuristic Glassmorphic Theme)
- **Database / API Layer**: Supabase Python Client (with Mock SQLite Wrapper)

---

## 🚀 Quick Start & Setup

### 1. Install Dependencies
Make sure you have Python installed, then run:
```bash
pip install -r requirements.txt
```

### 2. Run the Server
Launch the FastAPI backend (which statically serves the frontend at the root path `/`):
```bash
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8002
```

### 3. Open the Application
Open your browser and navigate to:
👉 **http://127.0.0.1:8002/**

---

## 📁 Repository Structure
```bash
├── backend/
│   ├── main.py                # FastAPI routes and static asset mounts
│   ├── logic.py               # Recommendation routing (Chaos vs. Taste vectors)
│   ├── supabase_client.py     # SQLite-backed Supabase mocking client
│   └── local_vortex.db        # Core SQLite database with content & embeddings
├── frontend/
│   ├── index.html             # Orbitron-styled responsive HUD dashboard
│   ├── styles.css             # Glassmorphic UI styles and gradients
│   └── app_v2.js              # Event tracker and UI state controller
├── .gitignore                 # Safe exclude config for secrets, caches & logs
├── Dockerfile                 # Production environment container config
└── requirements.txt           # Main python dependency manifest
```
