export const ENDPOINT="https://sawa-bbs-qr4p4ojpcq-dt.a.run.app/owner-approval";
export const numberOf=v=>/^[1-9][0-9]{2,3}$/.test(String(v))&&Number(v)>=400&&Number(v)<=1000?Number(v):null;
export function validJob(data,n){
  return !!data && data.number===n && numberOf(n)===n && typeof data.author==="string" &&
    typeof data.body==="string" && /^[a-f0-9]{64}$/.test(data.body_digest||"") &&
    ["unapproved","approved","already_claimed","expired_or_changed"].includes(data.status);
}
export function allowedToApprove(job,number){return validJob(job,number)&&job.status==="unapproved";}
export async function request(fetcher,token,{number,job=null}){
  if(numberOf(number)!==number||typeof token!=="string"||!token)throw Error("invalid");
  const post=job!==null;
  if(post&&!allowedToApprove(job,number))throw Error("invalid");
  const res=await fetcher(post?ENDPOINT:`${ENDPOINT}?number=${number}`,{
    method:post?"POST":"GET",credentials:"omit",cache:"no-store",redirect:"error",
    headers:{Authorization:"Bearer "+token,...(post?{"Content-Type":"application/json"}:{})},
    ...(post?{body:JSON.stringify({number,body_digest:job.body_digest})}:{})
  });
  const body=await res.json();
  if(!res.ok)throw Error(body.status||body.error||"unknown");
  return body;
}
