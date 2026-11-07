'use strict';
const {onSchedule} = require('firebase-functions/v2/scheduler');
const {onRequest} = require('firebase-functions/v2/https');
const {defineSecret} = require('firebase-functions/params');
const admin = require('firebase-admin');
const nodemailer = require('nodemailer');
const crypto = require('node:crypto');
admin.initializeApp();
const db = admin.firestore();
const SMTP_HOST=defineSecret('SMTP_HOST');
const SMTP_PORT=defineSecret('SMTP_PORT');
const SMTP_USER=defineSecret('SMTP_USER');
const SMTP_PASSWORD=defineSecret('SMTP_PASSWORD');
const MAIL_FROM=defineSecret('MAIL_FROM');
const REVIEW_LINK_SECRET=defineSecret('REVIEW_LINK_SECRET');
const SITE_URL=defineSecret('SITE_URL');
const escapeHTML=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;','\'':'&#39;'}[c]));
const b64=s=>Buffer.from(JSON.stringify(s)).toString('base64url');
const sign=(payload,secret)=>crypto.createHmac('sha256',secret).update(payload).digest('base64url');
const nowTW=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const mailer=()=>nodemailer.createTransport({host:SMTP_HOST.value(),port:Number(SMTP_PORT.value()),secure:Number(SMTP_PORT.value())===465,auth:{user:SMTP_USER.value(),pass:SMTP_PASSWORD.value()}});
const isChanged=(b)=> b.hasChanges === true && b.approved !== true;
const weeksOf=(b)=>Object.entries(b.weeks||{}).filter(([,v])=>v && !['正常聚會','未申請','不申請'].includes(String(v).trim()));
const secretList=[SMTP_HOST,SMTP_PORT,SMTP_USER,SMTP_PASSWORD,MAIL_FROM,REVIEW_LINK_SECRET,SITE_URL];
exports.dailyReviewDigest=onSchedule({schedule:'0 9 * * *',timeZone:'Asia/Taipei',region:'asia-east1',secrets:secretList},async()=>{
  const date=nowTW();
  const [users,bookings]=await Promise.all([db.collection('admin_users').where('active','==',true).where('notifyReview','==',true).get(),db.collection('venue_bookings').get()]);
  const selected=bookings.docs.filter(d=>isChanged(d.data()));
  // 檢視者(viewer)不寄審核信：信中連結具有核准權限。
  const adminRecipients=users.docs.filter(u=>u.data().role==='admin');
  if(!selected.length||!adminRecipients.length)return;
  // 每個日期只有一筆派送鎖，避免重複執行造成重寄。
  const ref=db.collection('system_mail_jobs').doc('review-'+date);
  const lock=await db.runTransaction(async tx=>{const snap=await tx.get(ref);if(snap.exists)return false;tx.create(ref,{status:'sending',createdAt:admin.firestore.FieldValue.serverTimestamp(),count:selected.length});return true;});
  if(!lock)return;
  const origin=SITE_URL.value().replace(/\/$/,'');
  try {
    const content=selected.map(d=>{
      const b=d.data(),id=d.id;
      const token=b64({id,until:Date.now()+36*3600000});
      const sig=sign(token,REVIEW_LINK_SECRET.value());
      const url=`${origin.replace(/\/$/,'')}/admin-users.html`;
      const link=`https://asia-east1-${process.env.GCLOUD_PROJECT}.cloudfunctions.net/approveReviewByEmail?t=${encodeURIComponent(token)}&s=${encodeURIComponent(sig)}`;
      return `<li style="margin-bottom:18px"><strong>${escapeHTML(b.groupId||id)}</strong>（${escapeHTML(b.month||'')}）<br>${weeksOf(b).map(([d,v])=>escapeHTML(d)+'：'+escapeHTML(v)).join('<br>')||'請至後台查看說明'}<br><a href="${link}">審核這筆申請</a> · <a href="${url}">權限管理</a></li>`;
    }).join('');
    const transporter=mailer();
    const results=await Promise.allSettled(adminRecipients.map(u=>transporter.sendMail({from:MAIL_FROM.value(),to:u.id,subject:`CLC YA｜${date} 待審核 ${selected.length} 筆`,text:`CLC YA 待審核 ${selected.length} 筆；請開啟 Email HTML 版點擊審核連結。`,html:`<h2>CLC YA｜每日 09:00 審核摘要</h2><p>目前共 ${selected.length} 筆待審核。點擊每筆「審核這筆申請」後，再按確認核准。</p><ol>${content}</ol>`})));
    const failed=results.filter(x=>x.status==='rejected');
    await ref.set({status:failed.length?'partial':'sent',sentAt:admin.firestore.FieldValue.serverTimestamp(),recipients:results.length,failed:failed.length},{merge:true});
    if(failed.length)console.error('Some review emails failed:',failed.length);
  }catch(err){await ref.set({status:'error',error:String(err.message).slice(0,300)},{merge:true});throw err;}
});

// 測試信已改由前端寫入 Firestore mail_jobs，交給 Google Apps Script 寄送；
// 原本的 SMTP 版 sendTestReviewEmail 已不再使用，故移除，避免兩套寄信機制並存。

exports.approveReviewByEmail=onRequest({region:'asia-east1',secrets:[REVIEW_LINK_SECRET]},async(req,res)=>{
  res.set('Cache-Control','no-store');
  const t=String(req.query.t||''),s=String(req.query.s||'');
  const check=sign(t,REVIEW_LINK_SECRET.value());
  if(!s||s.length!==check.length||!crypto.timingSafeEqual(Buffer.from(s),Buffer.from(check)))return res.status(403).send('無效的審核連結');
  let payload;try{payload=JSON.parse(Buffer.from(t,'base64url').toString('utf8'));}catch{return res.status(400).send('資料錯誤');}
  if(!payload.id||Date.now()>payload.until)return res.status(410).send('審核連結已過期');
  const safeId=escapeHTML(payload.id);
  if(req.method==='GET')return res.type('html').send(`<!doctype html><html lang="zh-TW"><meta name="viewport" content="width=device-width,initial-scale=1"><body style="font-family:system-ui;padding:30px;max-width:530px;margin:auto"><h2>CLC YA｜確認核准</h2><p>申請：${safeId}</p><p>請確認已查核可用場地。本連結有效期 36 小時，請勿轉寄。</p><form method="post"><button style="padding:12px 20px;background:#007e8a;color:white;border:0;border-radius:8px">確認核准</button></form></body></html>`);
  if(req.method!=='POST')return res.status(405).send('Method Not Allowed');
  // 簽署的連結本身就是短期一次性核准授權，勿轉寄；使用交易避免重複核准。
  const ref=db.collection('venue_bookings').doc(payload.id);
  const outcome=await db.runTransaction(async tx=>{const snap=await tx.get(ref);if(!snap.exists)return '找不到申請';if(snap.data().approved===true)return '這筆申請已核准';tx.update(ref,{approved:true,approvedAt:admin.firestore.FieldValue.serverTimestamp(),approvedVia:'dailyEmail'});return '核准成功';});
  res.type('html').send(`<meta charset="utf-8"><h2>${escapeHTML(outcome)}</h2><p>可關閉此頁。</p>`);
});
