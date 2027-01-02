import crypto from 'node:crypto';
import {getDocumentStorage,type DocumentStorage} from './document-storage.ts';
import {decryptPrivateDocument} from './private-document-crypto.ts';
import {postgresDocumentRepository} from './postgres-document-repository.ts';
const SHA=/^[a-f0-9]{64}$/;
export async function verifyVaultObject(storage:DocumentStorage,object:any):Promise<boolean>{
 try{
  if(object.storage_provider!==storage.provider||!SHA.test(String(object.storage_sha256||''))||!SHA.test(String(object.content_sha256||'')))return false;
  const stored=await storage.get(String(object.storage_key));
  return crypto.createHash('sha256').update(stored.body).digest('hex')===object.storage_sha256&&
    crypto.createHash('sha256').update(decryptPrivateDocument(stored.body)).digest('hex')===object.content_sha256;
 }catch{return false;}
}
/** Each independently observable result remains visible when a dependency fails. */
export async function getDocumentVaultHealth(){
 const [documentsResult,versionsResult]=await Promise.allSettled([postgresDocumentRepository.list(),postgresDocumentRepository.versionIntegrity()]);
 let storage:DocumentStorage|null=null;
 let health={configured:false,ok:false,provider:'unavailable',reason:'Object storage is not configured or unavailable.'};
 try{
  storage=getDocumentStorage();
  const result=await storage.healthCheck();
  health={...result,reason:result.ok?(result.configured?'':'Durable object storage is not configured.'):'Object storage health check failed.'};
 }catch{/* independent database counts remain available */}
 const documents=documentsResult.status==='fulfilled'?documentsResult.value:null;
 const versions=versionsResult.status==='fulfilled'?versionsResult.value:null;
 const privateFiles=documents?.filter(d=>d.sourceType==='private_file')??null;
 const checksummed=privateFiles?.filter(d=>SHA.test(String(d.storageSha256||''))&&SHA.test(String(d.contentSha256||'')))??null;
 const integrityMetadataComplete=privateFiles!==null&&checksummed!==null&&privateFiles.length===checksummed.length;
 const result:{id:string;valid:boolean}[]=[];
 // Bound verification to 50 versions and maximum 30s per readiness read.
 // A larger vault needs an independent reviewed verification report (fail closed).
 const deadline=Date.now()+30000;
 if(versions&&storage&&health.ok){
  for(const object of versions.objects.slice(0,50)){
    if(Date.now()>=deadline)break;
    result.push({id:`${object.document_id}:v${object.storage_version}`,valid:await verifyVaultObject(storage,object)});
  }
 }
 const documentObjectsVerified=versions!==null&&storage!==null&&health.ok&&versions.pending===0&&versions.inconsistent.length===0&&result.length===versions.objects.length&&result.every(r=>r.valid);
 const databaseAvailable=documents!==null&&versions!==null;
 return {provider:health.provider,storageProvider:health.provider,health,storageHealth:health,objectStorageConfigured:health.configured,databaseAvailable,
  privateDocumentCount:privateFiles?.length??null,integrityMetadataCoveragePercent:privateFiles===null||checksummed===null?null:privateFiles.length?Math.round(100*checksummed.length/privateFiles.length):100,
  retainedVersions:versions?.objects.length??null,pendingVersions:versions?.pending??null,unverifiedRecords:versions?.inconsistent.length??null,
  integrityMetadataComplete,objectIntegrityVerified:documentObjectsVerified,objectIntegrityFailures:result.filter(r=>!r.valid).map(r=>r.id),
  ready:databaseAvailable&&health.configured&&health.ok&&integrityMetadataComplete&&documentObjectsVerified};
}
