"""Loopback-only HTTP or HTTPS interface. Run from the repository root."""
from __future__ import annotations
import os, re, secrets
from pathlib import Path
from contextlib import contextmanager
from typing import Literal
from fastapi import FastAPI, Request, HTTPException
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field, StrictBool, StrictInt
from .engine import Engine, Settings

STATIC = Path(__file__).resolve().parent / "static"

class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
class Discussion(StrictModel):
    title: str = Field(min_length=1,max_length=120)
    brief: str = Field(min_length=1,max_length=3500)
class Run(StrictModel):
    mode: Literal["mock","live"]
    turns: StrictInt
    confirmed: StrictBool = False
    use_memory: StrictBool = False
    expected_revision: StrictInt
class Review(StrictModel):
    action: Literal["approve","continue"]
    note: str = Field(default="",max_length=3000)
class Memory(StrictModel):
    turn_id: str = Field(min_length=1,max_length=64)
    body: str = Field(min_length=1,max_length=1500)
    shared: StrictBool = False

def build_app(engine, secure=False):
    app=FastAPI(title="Atlas local collaboration",docs_url=None,redoc_url=None,openapi_url=None)
    csrf=secrets.token_urlsafe(32)
    @app.middleware("http")
    async def protect(request:Request,call_next):
        host=request.headers.get("host","")
        origin=request.headers.get("origin")
        scheme="https" if secure else "http"
        expected_origin=scheme+"://"+host
        # Reject unexpected hosts and cross-origin requests, even from other local sites.
        denial=None
        if not re.fullmatch(r"(?:localhost|127\.0\.0\.1)(?::[0-9]{1,5})?",host):
            denial="Only loopback hostnames are accepted."
        elif request.scope.get("scheme")!=scheme:
            denial="Incorrect connection scheme."
        elif origin is not None and origin!=expected_origin:
            denial="Cross-origin requests are blocked."
        elif request.method not in ("GET","HEAD"):
            if origin!=expected_origin or not secrets.compare_digest(request.headers.get("x-atlas-csrf",""),csrf):
                denial="Request verification failed."
            else:
                length=request.headers.get("content-length","0")
                if not length.isdigit() or int(length)>65536:
                    return JSONResponse({"detail":"Request too large."},413)
                if request.method=="POST" and request.headers.get("content-type","").split(";")[0]!="application/json":
                    denial="JSON is required."
        response=JSONResponse({"detail":denial},403) if denial else await call_next(request)
        response.headers.update({"Cache-Control":"no-store","X-Content-Type-Options":"nosniff",
          "X-Frame-Options":"DENY","Referrer-Policy":"no-referrer",
          "Content-Security-Policy":"default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"})
        return response
    @app.exception_handler(ValueError)
    async def value_error(request,exc):return JSONResponse({"detail":str(exc)},400)
    @app.exception_handler(KeyError)
    async def key_error(request,exc):return JSONResponse({"detail":"Discussion not found."},404)
    @app.get("/")
    def home():return FileResponse(STATIC/"index.html")
    @app.get("/api/state")
    def state():return {**engine.state(),"csrf":csrf,"transport":"https" if secure else "http"}
    @app.get("/api/discussions/{d}")
    def detail(d:str):return engine.detail(d)
    @app.post("/api/discussions")
    def create(body:Discussion):return engine.create(body.title,body.brief)
    @app.post("/api/discussions/{d}/run")
    def run(d:str,body:Run):
        return engine.run(d,body.mode,body.turns,body.confirmed,body.use_memory,body.expected_revision)
    @app.post("/api/discussions/{d}/review")
    def review(d:str,body:Review):return engine.review(d,body.action,body.note)
    @app.post("/api/discussions/{d}/memory")
    def memory(d:str,body:Memory):return engine.approve_memory(d,body.turn_id,body.body,body.shared)
    @app.delete("/api/discussions/{d}/memory/{m}")
    def delete_memory(d:str,m:str):return engine.remove_memory(d,m)
    @app.get("/api/export")
    def export():return JSONResponse(engine.export(),headers={"Content-Disposition":'attachment; filename="atlas-backup.json"'})
    app.mount("/static",StaticFiles(directory=STATIC),name="static")
    return app

@contextmanager
def instance_lock(data_dir):
    """Prevent two launcher processes from using the same ledger concurrently."""
    data_dir.mkdir(parents=True,exist_ok=True)
    with open(data_dir/"server.lock","a+b") as f:
        f.seek(0,2)
        if f.tell()==0:f.write(b"\0");f.flush()
        f.seek(0)
        try:
            if os.name=="nt":
                import msvcrt
                msvcrt.locking(f.fileno(),msvcrt.LK_NBLCK,1)
            else:
                import fcntl
                fcntl.flock(f.fileno(),fcntl.LOCK_EX|fcntl.LOCK_NB)
        except OSError:
            raise SystemExit("Another Atlas server is already using this data folder.") from None
        try:yield
        finally:
            f.seek(0)
            if os.name=="nt":msvcrt.locking(f.fileno(),msvcrt.LK_UNLCK,1)
            else:fcntl.flock(f.fileno(),fcntl.LOCK_UN)

def main():
    import uvicorn
    settings=Settings.from_env()
    port=int(os.getenv("ATLAS_PORT","8765"))
    if not 1024<=port<=65535:raise SystemExit("Invalid ATLAS_PORT.")
    secure=os.getenv("ATLAS_HTTPS")=="1"
    options={}
    if secure:
        from .tls import validate
        try:
            cert,key=validate(settings.data_dir)
        except (ValueError,OSError) as exc:
            raise SystemExit("HTTPS startup stopped: "+str(exc)) from None
        options={"ssl_certfile":str(cert),"ssl_keyfile":str(key)}
    with instance_lock(settings.data_dir):
        uvicorn.run(build_app(Engine(settings),secure=secure),host="127.0.0.1",port=port,workers=1,
                    proxy_headers=False,access_log=False,**options)

if __name__=="__main__":main()
