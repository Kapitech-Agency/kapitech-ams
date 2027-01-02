import crypto from 'node:crypto';
import type {MandiriMockConfig} from '../../server/kopra/mandiri-config.ts';
export const mockConfig=():MandiriMockConfig=>({
 environment:'mock',clientId:'synthetic-client',clientSecret:'synthetic-client-secret-not-a-bank-key-123456',partnerId:'synthetic-partner',channelId:'12345',
 privateKey:crypto.generateKeyPairSync('rsa',{modulusLength:2048}).privateKey,
 tokenPath:'/mock/token',endpoints:{balance:{method:'POST',path:'/mock/balance'},statement:{method:'POST',path:'/mock/statement'},beneficiary:{method:'POST',path:'/mock/beneficiary'},transfer:{method:'POST',path:'/mock/transfer'},status:{method:'POST',path:'/mock/status'}},
 timeoutMs:100,emptyGetBody:'empty',tokenRefreshBufferSeconds:90
});
