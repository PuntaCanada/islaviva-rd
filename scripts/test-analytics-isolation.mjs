// Test-only Cloudflare Web Analytics suppression, before navigation.
export function isAnalytics(url) {
 const u=new URL(url);
 return ['static.cloudflareinsights.com','cloudflareinsights.com','www.cloudflareinsights.com'].includes(u.hostname) ||
 (u.hostname==='islaviva-rd.pages.dev' && u.pathname.replace(/\/$/,'')==='/cdn-cgi/rum');
}
export async function trackingFreeContext(browser,options) {
 const context=await browser.newContext({...options,serviceWorkers:'block'});
 await context.route('**/*',route=>isAnalytics(route.request().url())?route.abort('blockedbyclient'):route.continue());
 return context;
}
