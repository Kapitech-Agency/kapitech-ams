import type {Request,Response,NextFunction} from 'express';
export const API_CONCURRENCY_LIMIT=40,UPLOAD_CONCURRENCY_LIMIT=4;
export function isUploadRequest(method:string,path:string):boolean{
 return (method==='PUT'&&/^\/api\/documents\/[^/]+\/content\/?$/.test(path))||(method==='POST'&&/^\/api\/leads\/(resume|brief)-upload\/?$/.test(path));
}
/** Bound admitted API and binary-body readers before parsing. Health checks remain
 * independent. Saturation is rejected before any mutation starts (never a false timeout). */
export function createApiAdmission(apiLimit=API_CONCURRENCY_LIMIT,uploadLimit=UPLOAD_CONCURRENCY_LIMIT){
 let active=0,uploads=0;
 return (req:Request,res:Response,next:NextFunction):void=>{
  if(!req.path.startsWith('/api/')||req.path==='/api/health'||req.path==='/api/health/ready'||req.method==='OPTIONS'){next();return;}
  const upload=isUploadRequest(req.method,req.path);
  if(active>=apiLimit||upload&&uploads>=uploadLimit){res.set('Retry-After','3');res.status(503).json({success:false,code:'SERVER_BUSY',error:'Server is busy. Please retry shortly.'});return;}
  active++;if(upload)uploads++;
  let released=false;const release=()=>{if(released)return;released=true;active--;if(upload)uploads--;};
  res.once('finish',release);res.once('close',release);
  next();
 };
}
