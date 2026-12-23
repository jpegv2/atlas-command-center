"""Optional interactive live launcher. Keys remain in this process environment."""
import getpass, os, sys
from .server import main

def launch():
    print("Atlas live setup — API calls may cost money. Read each provider's usage and data policy first.")
    print("No API requests are made until you start a live run in the local dashboard.")
    if input("Type ENABLE to configure live mode: ").strip()!="ENABLE":
        print("Cancelled.");return
    for prefix in ("OPENAI","XAI"):
        key=getpass.getpass(f"{prefix} API key (hidden): ").strip()
        model=input(f"{prefix} exact model ID: ").strip()
        if not key or not model:raise SystemExit("Both key and model ID are required.")
        os.environ[prefix+"_API_KEY"]=key
        os.environ[prefix+"_MODEL"]=model
        for direction in ("INPUT","OUTPUT"):
            env=prefix+"_"+direction+"_USD_PER_MTOK"
            os.environ[env]=input(f"{prefix} {direction.lower()} price in USD per million tokens: ").strip()
    os.environ["ATLAS_ENABLE_LIVE"]="1"
    main()
if __name__=="__main__":launch()
