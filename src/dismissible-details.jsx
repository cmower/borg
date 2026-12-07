import React,{useEffect,useRef} from 'react';

export function DismissibleDetails({children,...props}){
  const ref=useRef();
  useEffect(()=>{
    const outside=event=>{if(ref.current?.open&&!ref.current.contains(event.target))ref.current.open=false;};
    const escape=event=>{if(event.key==='Escape'&&ref.current?.open){ref.current.open=false;ref.current.querySelector('summary')?.focus();event.preventDefault();}};
    document.addEventListener('pointerdown',outside,true);document.addEventListener('focusin',outside);document.addEventListener('keydown',escape);
    return ()=>{document.removeEventListener('pointerdown',outside,true);document.removeEventListener('focusin',outside);document.removeEventListener('keydown',escape);};
  },[]);
  return <details ref={ref} {...props}>{children}</details>;
}
