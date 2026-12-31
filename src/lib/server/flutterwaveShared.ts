import { timingSafeEqual } from "node:crypto";
/** Pure Flutterwave helpers. Amounts major units. Dynamic first charge:
 plan amount=renewal, checkout amount=intro first month. Card-only subs. */
export type FlutterwaveEnvironment="test"|"live";
export type PaidPlanId="basic"|"creator"|"professional";
export type BillingPeriodId="monthly"|"yearly";
export function flutterwaveEnvironment(k:string|undefined|null):FlutterwaveEnvironment|null{const v=k?.trim()??"";if(v.startsWith("FLWSECK_TEST-"))return"test";if(v.startsWith("FLWSECK-"))return"live";return null}
export const REGIONAL_CURRENCIES:Record<string,{rate:number;decimals:number}>={NGN:{rate:1550,decimals:0},GBP:{rate:.79,decimals:2},EUR:{rate:.92,decimals:2},CAD:{rate:1.36,decimals:2},GHS:{rate:15.5,decimals:2},KES:{rate:129,decimals:0},ZAR:{rate:18.2,decimals:2},TZS:{rate:2500,decimals:0},UGX:{rate:3700,decimals:0},RWF:{rate:1450,decimals:0},MWK:{rate:1730,decimals:0},ZMW:{rate:25,decimals:2},XAF:{rate:600,decimals:0},XOF:{rate:600,decimals:0}};
export function isRegionalCurrency(c:string|null|undefined){return Boolean(REGIONAL_CURRENCIES[String(c??"").toUpperCase()])}
export function checkoutCurrencyFor(c:string|null|undefined){const u=String(c??"USD").toUpperCase();return u==="USD"||isRegionalCurrency(u)?u:"USD"}
export function regionalAmount(usd:number,code:string){const cfg=REGIONAL_CURRENCIES[code.toUpperCase()];if(!cfg)return Math.round(usd*100)/100;const v=usd*cfg.rate;return cfg.decimals===0?Math.round(v/100)*100:Math.round(v*100)/100}
export const PLAN_USD:Record<PaidPlanId,{monthly:number;yearly:number;name:string}>={basic:{monthly:8,yearly:57.6,name:"Starter"},creator:{monthly:21,yearly:151.2,name:"Creator"},professional:{monthly:50,yearly:360,name:"Pro"}};
export function planAmount(plan:PaidPlanId,period:BillingPeriodId,currency:string){return regionalAmount(PLAN_USD[plan][period],currency)}
export function introAmount(currency:string){return regionalAmount(1,currency)}
export function creditAmount(usd:number,currency:string){return regionalAmount(usd,currency)}
export function planSku(plan:PaidPlanId,period:BillingPeriodId,currency:string){return `flutterwave-${plan}-${period}-${currency.toLowerCase()}`}
export function subscriptionGrantsAccess(s:string){return["active","trialing","past_due"].includes(s)}
export function addBillingPeriod(from:Date,period:BillingPeriodId){const d=new Date(from);if(period==="yearly"){d.setUTCFullYear(d.getUTCFullYear()+1);return d}const day=d.getUTCDate();d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+1);const last=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();d.setUTCDate(Math.min(day,last));return d}
export function verifyFlutterwaveHash(header:string|null|undefined,secret:string|undefined|null){const a=Buffer.from((header??"").trim());const b=Buffer.from((secret??"").trim());return a.length>0&&a.length===b.length&&timingSafeEqual(a,b)}
export function normalizeAmountUsd(amount:number,currency:string|null|undefined,kind?:string|null,reference?:string|null){const ref=Number(String(reference??"").match(/x-credit-purchase-(\d+)-/)?.[1]??0);if(kind==="x_credits"&&[100,200,500].includes(ref))return ref/10;const code=String(currency??"USD").toUpperCase();if(code==="USD")return amount;const rate=REGIONAL_CURRENCIES[code]?.rate;return rate?amount/rate:amount}
export function matchPlanByAmount(amount:number,currency:string):{plan:PaidPlanId;period:BillingPeriodId;intro:boolean}|null{for(const plan of Object.keys(PLAN_USD)as PaidPlanId[])for(const period of["monthly","yearly"]as BillingPeriodId[])if(Math.abs(planAmount(plan,period,currency)-amount)<.01)return{plan,period,intro:false};if(Math.abs(introAmount(currency)-amount)<.01)return{plan:"basic",period:"monthly",intro:true};return null}
