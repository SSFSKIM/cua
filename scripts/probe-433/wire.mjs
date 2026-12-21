import {createConnection} from 'node:net';
export class Wire {
 // The engine creates its socket inode before listen is ready: only the pre-connect ENOENT/ECONNREFUSED are retried, within timeoutMs; no RPC is ever retried.
 static async connect(path,{timeoutMs=5000,retryMs=25}={}){
  const end=Date.now()+timeoutMs;
  for(;;){
   try {return await Wire.#attempt(path);}
   catch(e){if((e.code!=='ENOENT'&&e.code!=='ECONNREFUSED')||Date.now()+retryMs>=end)throw e;}
   await new Promise(r=>setTimeout(r,retryMs));
  }
 }
 static #attempt(path){return new Promise((ok,no)=>{const s=createConnection(path);s.once('connect',()=>{s.off('error',no);ok(new Wire(s));});s.once('error',e=>{s.destroy();no(e);});});}
 constructor(socket){
  this.socket=socket;this.buffer=Buffer.alloc(0);this.pending=new Map();this.serial=0;this.lineage=null;
  socket.on('data',data=>{try {
   this.buffer=Buffer.concat([this.buffer,data]);
   while(this.buffer.length>=4){const n=this.buffer.readUInt32LE();if(n>64*1024*1024)throw Error('oversized engine frame');if(this.buffer.length<4+n)break;
    const r=JSON.parse(this.buffer.subarray(4,4+n));this.buffer=this.buffer.subarray(4+n);const p=this.pending.get(r.id);if(p){clearTimeout(p.timer);this.pending.delete(r.id);p.ok(r);}
   }
  } catch(e){this.fail(e);}});
  socket.on('error',e=>this.fail(e));socket.on('close',()=>this.fail(Error('engine socket closed')));
 }
 fail(e){for(const p of this.pending.values()){clearTimeout(p.timer);p.no(e);}this.pending.clear();}
 async call(method,params){
  const id=++this.serial,b=Buffer.from(JSON.stringify({jsonrpc:'2.0',id,method,params})),h=Buffer.alloc(4);h.writeUInt32LE(b.length);
  const reply=await new Promise((ok,no)=>{const timer=setTimeout(()=>{this.pending.delete(id);no(Error('RPC timeout '+method));},30000);this.pending.set(id,{ok,no,timer});this.socket.write(Buffer.concat([h,b]));});
  if(method==='ping')this.ownership=reply.result?.appOwnership===1;
  return reply;
 }
 async execute(method,args,{deadlineMs=25000}={}){
  // A trial may repeat its cap read. Only the last delivered observation backs the click, never a guessed count.
  if(method==='get_app_state')this.revision=undefined;
  const observedRevision=this.ownership&&method==='click'?this.revision:undefined;
  const result=await this.call('execute',{method,args,lineage:this.lineage,observedRevision,deadlineUnixMilliseconds:Date.now()+deadlineMs});
  if(method==='get_app_state'){this.lineage=result.result?.lineage??null;this.revision=result.result?.revision;}
  return result;
 }
 close(){this.socket.end();}
}
