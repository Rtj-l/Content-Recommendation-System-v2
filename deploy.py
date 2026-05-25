import os
import subprocess
import webbrowser
import sys

def main():
    print("🚀 Starting Automatic Deployment to Hugging Face...")
    
    # Check if huggingface_hub is installed, if not try to install it quietly
    try:
        import huggingface_hub
    except ImportError:
        print("📦 Installing required deployment tools...")
        subprocess.check_call([sys.executable, "-m", "pip", "install", "-q", "huggingface_hub"])
        import huggingface_hub
    
    from huggingface_hub import login, HfApi
    
    print("\n1. Opening your browser to get your Secure Access Token...")
    webbrowser.open("https://huggingface.co/settings/tokens")
    
    print("\n👉 Please click 'Create new token' (make sure to select 'Write' permissions).")
    print("👉 Copy the token and paste it below.")
    token = input("Paste Token Here: ").strip()
    
    if not token:
        print("❌ Error: You must provide a token to deploy.")
        return

    print("\n2. Logging in securely...")
    try:
        login(token=token)
    except Exception as e:
        print(f"❌ Login failed: {e}")
        return

    print("\n3. Uploading your files correctly...")
    api = HfApi()
    
    try:
        # Uploads the entire current folder directly to the root of the space!
        api.upload_folder(
            folder_path=".",
            repo_id="rtj1104/content-sys",
            repo_type="space",
            # Ignore some local unneeded files to make upload faster
            ignore_patterns=[".git", "__pycache__", "*.pyc", "deploy.py", "backend.log"]
        )
        print("\n✅ DONE! Your files are exactly where they need to be.")
        print("🌍 Your site is now building and will be live in 2-3 minutes at:")
        print("   👉 https://rtj1104-content-sys.hf.space")
    except Exception as e:
        print(f"\n❌ Upload failed: {e}")
        print("Make sure your token has 'Write' permissions and 'rtj1104/content-sys' is the correct Space name.")

if __name__ == "__main__":
    main()
