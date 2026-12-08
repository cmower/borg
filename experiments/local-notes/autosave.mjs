// Save after a pause, and periodically during uninterrupted typing.
export function createAutosave(save,{delay=800,maxWait=5000}={}) {
  let idle=null,deadline=null;
  function cancel(){clearTimeout(idle);clearTimeout(deadline);idle=deadline=null;}
  function flush(){cancel();return save();}
  function schedule(){clearTimeout(idle);idle=setTimeout(flush,delay);if(deadline===null)deadline=setTimeout(flush,maxWait);}
  return {schedule,cancel,flush};
}
