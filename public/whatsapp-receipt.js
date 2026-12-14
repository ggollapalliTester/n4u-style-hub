const whatsAppBusiness={name:'N4U Style Hub Nandyala',phone:'+91 6302117572'};
const shopLogoUrl='/n4u-logo.png';
const whatsAppGroupLink=/^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9]+\/?(?:\?[\w%&=.-]+)?$/;
const isAndroidPhone=()=>navigator.userAgentData?.platform==='Android'||/Android/i.test(navigator.userAgent);

async function loyaltyStampFile({billNo,total,stamps,need}){
  const mark=new Image();
  mark.src=shopLogoUrl;
  await mark.decode();
  const crop=Math.min(mark.naturalWidth,mark.naturalHeight)*.65;
  const columns=Math.min(need,8);
  const rows=Math.ceil(need/columns);
  const canvas=document.createElement('canvas');
  canvas.width=720;
  canvas.height=284+rows*82;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#fffefa';
  ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.fillStyle='#1a2922';
  ctx.fillRect(0,0,canvas.width,112);
  ctx.textAlign='center';
  ctx.textBaseline='middle';
  ctx.fillStyle='#e5c591';
  ctx.font='bold 36px Georgia, serif';
  ctx.fillText('N4U Style Hub',360,57);
  ctx.fillStyle='#294638';
  ctx.font='bold 25px system-ui, sans-serif';
  ctx.fillText('Bill #'+billNo+' · '+total,360,150);
  ctx.font='bold 34px system-ui, sans-serif';
  ctx.fillText(stamps+' out of '+need,360,204);
  for(let slot=0;slot<need;slot++){
    const filled=slot<stamps;
    const x=360+(slot%columns-(columns-1)/2)*79;
    const y=268+Math.floor(slot/columns)*82;
    ctx.beginPath();
    ctx.arc(x,y,30,0,2*Math.PI);
    ctx.lineWidth=filled?3:2;
    ctx.strokeStyle=filled?'#294638':'#829087';
    ctx.setLineDash(filled?[]:[5,4]);
    ctx.stroke();
    if(filled)ctx.drawImage(mark,(mark.naturalWidth-crop)/2,(mark.naturalHeight-crop)/2,crop,crop,x-20,y-20,40,40);
  }
  ctx.fillStyle='#565f56';
  ctx.font='21px system-ui, sans-serif';
  ctx.fillText('Loyalty stamps',360,canvas.height-31);
  const png=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
  if(!png)throw new Error('Could not create the loyalty stamp image');
  return new File([png],'n4u-bill-'+billNo+'-loyalty.png',{type:'image/png'});
}

function whatsAppBusinessIntent(phone,message){
  if(!/^\d{10}$/.test(phone)||!message)return '';
  return 'intent://send?phone=91'+phone+'&text='+encodeURIComponent(message)+
    '#Intent;scheme=whatsapp;package=com.whatsapp.w4b;end';
}

function whatsAppPhoneLink(phone,message){
  const url=new URL('/whatsapp-receipt.html',location.origin);
  // The draft stays in the fragment, which browsers do not send to Hosting.
  url.hash='phone='+encodeURIComponent(phone)+'&message='+encodeURIComponent(message);
  return url.href;
}

async function receiptQrDataUrl(link){
  const {qrcode}=await import('/vendor/qrcode-generator.js');
  const qr=qrcode(0,'L');
  qr.addData(link);
  qr.make();
  return qr.createDataURL(5,20);
}

async function showReceiptQr(phone,message,note){
  try{
    const image=document.getElementById('handoff-qr');
    image.src=await receiptQrDataUrl(whatsAppPhoneLink(phone,message));image.hidden=false;
    note.textContent='Scan the QR with the shop’s Android phone, then tap Open WhatsApp Business.';
  }catch{
    note.textContent='Open this saved bill in the billing app on your Android phone and tap Share to WhatsApp.';
  }
}

if(document.getElementById('handoff')){
  const params=new URLSearchParams(location.hash.slice(1));
  const phone=params.get('phone')||'';
  const message=params.get('message')||'';
  const intent=whatsAppBusinessIntent(phone,message);
  const note=document.getElementById('handoff-note');
  if(intent){
    document.getElementById('handoff-recipient').textContent='To +91 '+phone;
    const draft=document.getElementById('handoff-draft');
    draft.textContent=message;draft.hidden=false;
    if(isAndroidPhone()){
      const open=document.getElementById('handoff-open');
      open.href=intent;open.hidden=false;
      note.textContent='Confirm WhatsApp Business is using '+whatsAppBusiness.phone+', then tap Send.';
    }else{
      void showReceiptQr(phone,message,note);
    }
  }else{
    note.textContent='Open a receipt link from the N4U billing app to view the message.';
  }
}
