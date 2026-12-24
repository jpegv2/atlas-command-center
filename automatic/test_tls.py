import tempfile
import unittest
import ssl
import subprocess
import sys
import socket
import os
import time
import urllib.request
import http.client
import json
from pathlib import Path
from cryptography import x509
from cryptography.hazmat.primitives import serialization
from fastapi.testclient import TestClient
from .engine import Engine, Settings, Provider
from .server import build_app
from .tls import generate, validate, paths

class TLSChecks(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.dir=Path(self.tmp.name)
    def test_certificate_scope_and_reuse(self):
        cert,key,root_pem,root_der=generate(self.dir)
        original=[p.read_bytes() for p in (cert,key,root_pem,root_der)]
        self.assertEqual(generate(self.dir),(cert,key,root_pem,root_der))
        self.assertEqual(original,[p.read_bytes() for p in (cert,key,root_pem,root_der)])
        self.assertEqual(len(list(cert.parent.iterdir())),4)
        root=x509.load_pem_x509_certificate(root_pem.read_bytes())
        leaf=x509.load_pem_x509_certificate(cert.read_bytes())
        leaf.verify_directly_issued_by(root)
        self.assertEqual(root.extensions.get_extension_for_class(x509.BasicConstraints).value.path_length,0)
        self.assertFalse(leaf.extensions.get_extension_for_class(x509.BasicConstraints).value.ca)
        key_public=serialization.load_pem_private_key(key.read_bytes(),password=None).public_key()
        self.assertEqual(key_public.public_numbers(),leaf.public_key().public_numbers())
        self.assertEqual(validate(self.dir),(cert,key))
    def test_no_fallback_if_missing(self):
        with self.assertRaises(ValueError):
            validate(self.dir)
    def test_secure_origin_and_csrf(self):
        settings=Settings(self.dir,False,{"Atlas":Provider("","",0,0),"Grok":Provider("","",0,0)})
        app=build_app(Engine(settings),secure=True)
        client=TestClient(app,base_url="https://localhost:8765")
        state=client.get("/api/state").json()
        self.assertEqual(state["transport"],"https")
        body={"title":"Secure test","brief":"No external requests"}
        headers={"Origin":"https://localhost:8765","X-Atlas-CSRF":state["csrf"]}
        self.assertEqual(client.post("/api/discussions",headers=headers,json=body).status_code,200)
        self.assertEqual(client.post("/api/discussions",headers={**headers,"Origin":"http://localhost:8765"},json=body).status_code,403)
        self.assertEqual(client.post("/api/discussions",headers={"Origin":"https://localhost:8765"},json=body).status_code,403)
        self.assertEqual(client.get("/api/state",headers={"Host":"bad.example"}).status_code,403)
        http_client=TestClient(app,base_url="http://localhost:8765")
        self.assertEqual(http_client.get("/api/state",headers={"X-Forwarded-Proto":"https"}).status_code,403)
    def test_real_tls_server(self):
        _,_,root_pem,_=generate(self.dir)
        with socket.socket() as s:
            s.bind(("127.0.0.1",0));port=s.getsockname()[1]
        env={**os.environ,"ATLAS_DATA_DIR":str(self.dir),"ATLAS_PORT":str(port),"ATLAS_HTTPS":"1","ATLAS_ENABLE_LIVE":"0"}
        env.pop("OPENAI_API_KEY",None);env.pop("XAI_API_KEY",None)
        proc=subprocess.Popen([sys.executable,"-m","automatic.server"],env=env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        self.addCleanup(lambda: (proc.terminate(),proc.wait(timeout=10)) if proc.poll() is None else None)
        base=f"https://localhost:{port}"
        trusted=ssl.create_default_context(cafile=str(root_pem))
        opener=urllib.request.build_opener(urllib.request.ProxyHandler({}),urllib.request.HTTPSHandler(context=trusted))
        for _ in range(60):
            try:
                response=opener.open(base+"/api/state",timeout=1)
                state=json.load(response)
                break
            except (OSError,urllib.error.URLError):
                if proc.poll() is not None: self.fail("HTTPS server exited")
                time.sleep(.1)
        else:self.fail("HTTPS server did not become ready")
        self.assertEqual(state["transport"],"https")
        self.assertFalse(state["live_ready"])
        body={"title":"TLS simulation","brief":"Verify encrypted request and review gate"}
        headers={"Origin":base,"X-Atlas-CSRF":state["csrf"],"Content-Type":"application/json"}
        def post(path,payload):
            return json.load(opener.open(urllib.request.Request(base+path,data=json.dumps(payload).encode(),headers=headers,method="POST"),timeout=3))
        d=post("/api/discussions",body)
        r=post("/api/discussions/"+d["id"]+"/run",{"mode":"mock","turns":2,"confirmed":False,"use_memory":False,"expected_revision":d["revision"]})
        self.assertEqual(r["status"],"review")
        self.assertEqual(len(r["turns"]),2)
        self.assertEqual(json.load(opener.open(base+"/api/state"))["usage"]["reserved_requests_today"],0)
        # A client without the generated trust root must reject TLS; no verification bypass.
        with self.assertRaises(urllib.error.URLError):
            urllib.request.build_opener(urllib.request.ProxyHandler({})).open(base,timeout=3)
        with self.assertRaises((urllib.error.URLError,http.client.RemoteDisconnected)):
            urllib.request.build_opener(urllib.request.ProxyHandler({})).open(f"http://127.0.0.1:{port}",timeout=3)

if __name__=="__main__":unittest.main()
