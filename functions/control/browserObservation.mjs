// Bounded, authenticated client samples, never used as commands.
const fail=(code,status=400)=>{throw Object.assign(new Error(code),{code,status})};
const object=x=>x&&typeof x==="object"&&!Array.isArray(x);
function validate(v,depth=0){
  if(depth>10)fail("REPORT_DEPTH");
  if(typeof v==="string" && (v.length>600||/\b[0-9a-f]{64}\b/i.test(v)))fail("REPORT_STRING");
  if(typeof v==="number"&&!Number.isFinite(v))fail("REPORT_NUMBER");
  if(v&&typeof v==="object"){
    if(Array.isArray(v)&&v.length>180)fail("REPORT_ARRAY");
    for(const [k,x] of Object.entries(v)){
      if(k.length>100||/^(?:__proto__|prototype|constructor|cookie|token|sessionId|authorization|credentials)$/i.test(k))fail("REPORT_FIELD");
      validate(x,depth+1);
    }
  }
}
export function prepareBrowserReport(data,{clientId,sequence,observation,revision,build}){
  if(typeof clientId!=="string"||!/^[a-f0-9-]{36}$/i.test(clientId)||!Number.isSafeInteger(sequence)||sequence<1)
    fail("INVALID_REPORT_ID");
  if(!object(observation)||Buffer.byteLength(JSON.stringify(observation))>24576)fail("INVALID_REPORT");
  const {state,failure}=observation;
  if(failure!==undefined){
    if(typeof failure!=="string"||!/^LAB_[A-Z_]{3,50}$/.test(failure)||state!==undefined)fail("INVALID_FAILURE");
  }else{
    if(!object(state)||!object(state.parameters)||(state.running!==undefined&&typeof state.running!=="boolean"))
      fail("INVALID_MODEL_READOUT");
    validate(state);
  }
  const now=Date.now();
  const last=data.attached;
  if(data.viewOwner===clientId && sequence<=data.viewSequence)fail("STALE_REPORT",409);
  if(last?.revision===revision&&now-Date.parse(last.reportedAt)<1000)fail("REPORT_RATE_LIMIT",429);
  const retired=data.retiredOwners??[];
  if(retired.includes(clientId))fail("STALE_REPORT",409);
  const reportedAt=new Date(now).toISOString();
  const next={attached:{revision,build,reportedAt,kind:failure?"browser-error":"browser-model",...(failure?{failure}:{})},
    viewOwner:clientId,viewSequence:sequence,liveReadout:JSON.stringify(state??null)};
  if(data.viewOwner&&data.viewOwner!==clientId)next.retiredOwners=[...retired.slice(-15),data.viewOwner];
  if(!failure){
    const points=JSON.parse(data.liveSamples??"[]").slice(-11);
    points.push({revision,reportedAt,state});
    while(points.length>1&&Buffer.byteLength(JSON.stringify(points))>48000)points.shift();
    next.liveSamples=JSON.stringify(points);
  }
  return next;
}
