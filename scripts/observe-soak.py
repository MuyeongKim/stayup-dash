"""Read a running ego lite test tab every five minutes. Never reopen or reload it."""
import json
import subprocess
import sys
import time
from pathlib import Path

folder = Path(sys.argv[1])
state = json.loads((folder / 'status.json').read_text())
script = """
const space=(await listTaskSpaces()).find(s=>s.name==="STAY UP 점검")
if (!space || space.ownership!=="agent") {
  console.log("STOP",space?.ownership || "closed")
} else {
  const task=await useTaskSpace(space.name), p=task.page('p1')
  if(await p.url()!==URL_EXPECTED) console.log("STOP changed URL")
  else console.log(JSON.stringify(await p.evaluate(()=>({
    visible:document.visibilityState, runId:window.__SOAK__?.runId,
    minutes:window.__SOAK__?.minutes, beats:window.__SOAK__?.beats,
    renewals:window.__SOAK__?.renewals, status:window.__SOAK__?.status
  }))))
}
""".replace('URL_EXPECTED', json.dumps(state['url']))
while True:
    latest = json.loads((folder / 'status.json').read_text())
    if (latest['status'] != 'running' or latest['runId'] != state['runId']
            or time.time() - latest['receivedAt']/1000 > 90):
        break
    try:
        result = subprocess.run(['ego-browser', 'nodejs', '-e', script], capture_output=True,
                                text=True, timeout=45)
        line = (result.stdout or result.stderr).splitlines()[0][:500]
    except (subprocess.TimeoutExpired, IndexError) as err:
        line = str(type(err))
    print(json.dumps(dict(at=time.time(), observation=line), ensure_ascii=False), flush=True)
    if 'STOP' in line:
        break
    time.sleep(300)
