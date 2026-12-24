import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
import httpx
from fastapi.testclient import TestClient
from .engine import Engine, Settings, Provider
from .server import build_app, instance_lock

class EngineTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup)
        self.calls=[]
        self.settings=Settings(Path(self.tmp.name),True,{"Atlas":Provider("fake-secret-a","fake-openai",1,2),"Grok":Provider("fake-secret-g","fake-xai",1,2)})
        self.e=Engine(self.settings,self.fake)
    def fake(self,p,c,prompt,tokens):
        self.calls.append((p,prompt,tokens))
        return f"Summary: {p} example\nProposal: verified sample\nCross-review: inspect\nRisks: none established\nNext action: review",100,70
    def create(self,title="Proof",brief="Test cinematic storyboard"):return self.e.create(title,brief)
    def run_it(self,d,mode="live",count=2,confirm=True,memory=False):
        return self.e.run(d["id"],mode,count,confirm,memory,d["revision"])
    def test_mock_no_calls_and_gate(self):
        d=self.create();r=self.run_it(d,"mock",4)
        self.assertEqual([t["provider"] for t in r["turns"]],["Atlas","Grok","Atlas","Grok"])
        self.assertEqual(self.calls,[]);self.assertEqual(r["status"],"review")
        self.assertEqual(self.e.state()["usage"]["reserved_requests_today"],0)
        self.assertTrue(all(t["mode"]=="mock" for t in r["turns"]))
        with self.assertRaises(ValueError):self.run_it(r,"mock")
        with self.assertRaises(ValueError): self.e.approve_memory(r["id"],r["turns"][0]["id"],"fake lesson")
        ready=self.e.review(r["id"],"continue","Review completed")
        with self.assertRaises(ValueError):self.run_it(ready,"live")
    def test_user_approval_and_retrieval(self):
        d=self.create()
        with self.assertRaises(ValueError):self.run_it(d,confirm=False)
        self.assertEqual(self.calls,[])
        r=self.run_it(d)
        self.assertEqual([x[0] for x in self.calls],["Atlas","Grok"])
        self.assertIn("Atlas example",self.calls[1][1])
        self.assertEqual(r["evaluation"]["complete_format_count"],2)
        s=self.e.approve_memory(r["id"],r["turns"][0]["id"],"Cinematic storyboard lens continuity",True)
        self.e.approve_memory(r["id"],r["turns"][1]["id"],"Cinematic storyboard private topic",False)
        second=self.create("Storyboarding","Cinematic storyboard continuity")
        result=self.run_it(second,memory=True)
        self.assertIn("Cinematic storyboard lens continuity",self.calls[2][1])
        self.assertNotIn("private topic",self.calls[2][1])
        self.assertEqual(result["status"],"review")
        self.e.remove_memory(s["id"],s["memories"][0]["id"])
        self.assertEqual(self.e.retrieve(second["id"],"Cinematic storyboard"),[])
        self.assertNotIn("fake-secret",json.dumps(self.e.export()))
    def test_no_memory_unless_selected(self):
        r=self.run_it(self.create());self.e.approve_memory(r["id"],r["turns"][0]["id"],"Storyboard unique lesson",True)
        d=self.create("Storyboard","Storyboard")
        self.run_it(d,memory=False)
        self.assertNotIn("unique lesson",self.calls[2][1])
    def test_limit_and_stale_revision(self):
        self.e=Engine(Settings(Path(self.tmp.name),True,self.settings.providers,daily_requests=1),self.fake)
        d=self.create();r=self.run_it(d)
        self.assertEqual(len(self.calls),1)
        self.assertEqual(r["runs"][0]["status"],"failed")
        self.assertIn("ceiling",r["runs"][0]["error"])
        ready=self.e.review(d["id"],"continue","")
        with self.assertRaises(ValueError):self.run_it(d)
        self.run_it(ready);self.assertEqual(len(self.calls),1)
    def test_live_disabled(self):
        self.e=Engine(Settings(Path(self.tmp.name),False,self.settings.providers),self.fake)
        with self.assertRaises(ValueError):self.run_it(self.create())
        self.assertEqual(self.calls,[])
    def test_failure_reserved_no_retry(self):
        def failed(*a):
            self.calls.append(a[0]);raise RuntimeError("Provider unavailable")
        self.e.adapter=failed
        r=self.run_it(self.create());self.assertEqual(self.calls,["Atlas"])
        self.assertEqual(r["status"],"review")
        ledger=self.e.export()["data"]["ledger"]
        self.assertEqual(ledger[0]["status"],"unknown")
        self.assertEqual(self.e.state()["usage"]["reserved_requests_today"],1)
    def test_restart(self):
        r=self.run_it(self.create(),"mock")
        new=Engine(self.settings,self.fake)
        self.assertEqual(new.detail(r["id"])["turns"],r["turns"])
    def test_estimate_limit(self):
        providers={p:Provider("fake","fake-model",1000,1000) for p in ("Atlas","Grok")}
        self.e=Engine(Settings(Path(self.tmp.name),True,providers,per_run_usd=.01),self.fake)
        r=self.run_it(self.create());self.assertEqual(self.calls,[]);self.assertIn("ceiling",r["runs"][0]["error"])
    def test_official_adapter_payload_parsing(self):
        requests=[]
        def respond(req):
            requests.append(req)
            return httpx.Response(200,json={"status":"completed","output":[{"type":"message","content":[{"type":"output_text","text":"verified fake HTTP"}]}],"usage":{"input_tokens":7,"output_tokens":8}})
        actual_client=httpx.Client
        with patch("automatic.engine.httpx.Client",side_effect=lambda **kw: actual_client(transport=httpx.MockTransport(respond),**kw)):
            for p,url in (("Atlas","https://api.openai.com/v1/responses"),("Grok","https://api.grok.com/v1/responses")):
                self.assertEqual(self.e._provider_call(p,self.settings.providers[p],"test",1000),("verified fake HTTP",7,8))
                req=requests[-1];self.assertEqual(str(req.url),url)
                payload=json.loads(req.content);self.assertEqual(payload["tools"],[]);self.assertIs(payload["store"],False);self.assertEqual(payload["max_output_tokens"],1000)
            for provider,model in (("Atlas","gpt-6.1-terra"),("Grok","grok-4.3")):
                self.e._provider_call(provider,Provider("fake-key",model,1,5),"test",1000)
                self.assertEqual(json.loads(requests[-1].content)["reasoning"],{"effort":"low"})
    def test_http_api_and_security(self):
        client=TestClient(build_app(self.e),base_url="http://localhost")
        r=client.get("/");self.assertEqual(r.status_code,200);self.assertIn("AI command center",r.text)
        self.assertEqual(client.get("/static/app.js").status_code,200)
        self.assertIn("frame-ancestors 'none'",r.headers["content-security-policy"])
        self.assertEqual(client.get("/api/state",headers={"Host":"evil.test"}).status_code,403)
        self.assertEqual(client.get("/api/state",headers={"Origin":"https://evil.test"}).status_code,403)
        state=client.get("/api/state").json();self.assertNotIn("fake-secret",json.dumps(state))
        body={"title":"API smoke test","brief":"No provider calls"}
        self.assertEqual(client.post("/api/discussions",json=body).status_code,403)
        headers={"Origin":"http://localhost","X-Atlas-CSRF":state["csrf"]}
        self.assertEqual(client.post("/api/discussions",headers={**headers,"Origin":"http://evil.test"},json=body).status_code,403)
        self.assertEqual(client.post("/api/discussions",headers=headers,json={"title":"x","brief":"x","surprise":True}).status_code,422)
        d=client.post("/api/discussions",headers=headers,json=body).json();self.assertEqual(d["status"],"ready")
        p="/api/discussions/"+d["id"]
        result=client.post(p+"/run",headers=headers,json={"mode":"mock","turns":2,"confirmed":False,"use_memory":False,"expected_revision":d["revision"]})
        self.assertEqual(result.status_code,200);self.assertEqual(len(result.json()["turns"]),2)
        self.assertEqual(client.post(p+"/review",headers=headers,json={"action":"approve","note":"Verified fixture"}).json()["status"],"approved")
        self.assertEqual(client.get("/api/export").status_code,200)
        self.assertEqual(self.calls,[])
    def test_instance_lock(self):
        with instance_lock(Path(self.tmp.name)):
            with self.assertRaises(SystemExit):
                with instance_lock(Path(self.tmp.name)):pass

if __name__=="__main__":unittest.main()
