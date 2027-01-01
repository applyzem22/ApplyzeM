"use strict";
(function(root){
 const definitions=[
  {id:"linkedin",hosts:["linkedin.com"],name:"LinkedIn",terms:{name:["first name","last name","full name","candidate name"],email:["email address","email"],phone:["phone number","mobile phone","phone"],location:["city","location","current location","postal code"]}},
  {id:"indeed",hosts:["indeed.com"],name:"Indeed",terms:{name:["full name","name"],email:["email address","email"],phone:["phone number","mobile phone","phone"],location:["city","location","address"]}},
  {id:"naukri",hosts:["naukri.com"],name:"Naukri",terms:{name:["full name","name"],email:["email id","email address","email"],phone:["mobile number","mobile","phone"],location:["current location","city","location"]}},
  {id:"foundit",hosts:["foundit.in","foundit.com"],name:"Foundit",terms:{name:["full name","name"],email:["email id","email address","email"],phone:["mobile number","mobile","phone"],location:["current location","city","location"]}}
 ];
 const common={name:["full name","your name","first and last name","candidate name"],email:["email","email address"],phone:["phone","mobile","contact number","telephone"],location:["city","location","current location"]};
 function forHost(value){let host="";try{host=new URL(value).hostname.toLowerCase().replace(/^www\./,"");}catch{return{id:"direct",name:"Generic employer form",terms:common};}const found=definitions.find(item=>item.hosts.some(domain=>host===domain||host.endsWith("."+domain)));return found?{id:found.id,name:found.name,terms:{...common,...found.terms}}:{id:"direct",name:"Generic employer form",terms:common};}
 root.ApplyzeMAdapters={forHost,platforms:definitions.map(x=>x.id)};
})(globalThis);
