// Conservative, repository-local cleanup. Default is dry run.
const repo=process.env.GITHUB_REPOSITORY, token=process.env.GITHUB_TOKEN;
if(!repo||!token)throw Error("Missing repository or token");
const apply=process.env.APPLY_CLEANUP==="true";
const base="https://api.github.com/repos/"+repo;
async function api(path,method="GET"){const res=await fetch(base+path,{method,headers:{Authorization:"Bearer "+token,Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28"}});if(!res.ok)throw Error(method+" "+path+" "+res.status);return res.status===204?null:res.json()}
const all=[];for(let page=1;;page++){const data=await api("/actions/artifacts?per_page=100&page="+page);all.push(...data.artifacts);if(data.artifacts.length<100)break}
const screenshots=new Set(["excursion-smartphone-review","outage-mobile-screens","islaviva-chromium-screenshots"]);
const temporary=new Set(["temporary-test-results","temporary-test-files"]);
const inventory={};for(const a of all){const g=inventory[a.name]??={count:0,bytes:0,oldest:a.created_at,newest:a.created_at};g.count++;g.bytes+=a.size_in_bytes||0;if(a.created_at<g.oldest)g.oldest=a.created_at;if(a.created_at>g.newest)g.newest=a.created_at}console.log("ARTIFACT_INVENTORY "+JSON.stringify(inventory));
const seen=new Map();const now=Date.now();
let count=0,bytes=0;const candidates=[];
for(const a of all.sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at)||b.id-a.id)){
 const screenshot=screenshots.has(a.name),temp=temporary.has(a.name);
 if(!screenshot&&!temp)continue;
 const n=(seen.get(a.name)||0)+1;seen.set(a.name,n);
 if(n<=2||a.expired||!a.workflow_run?.id)continue;
 const age=now-Date.parse(a.created_at);if(!Number.isFinite(age)||age<(screenshot?(n>5?1:3):1)*86400000)continue;
 const run=await api("/actions/runs/"+a.workflow_run.id);
 if(run.status!=="completed"||run.conclusion!=="success"||run.event==="pull_request")continue;
 candidates.push(a);
}
console.log(JSON.stringify({repo,apply,total:all.length,candidates:candidates.map(a=>({id:a.id,name:a.name,created:a.created_at,bytes:a.size_in_bytes}))},null,2));
for(const a of candidates){if(apply)await api("/actions/artifacts/"+a.id,"DELETE");count++;bytes+=a.size_in_bytes||0}
console.log(JSON.stringify({apply,count,bytes}));
