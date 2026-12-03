// Adapter for the deployed weather Worker; do not activate unapproved sources.
export function combine(weather, radar, registry) {
  const active = registry.filter(s => s.enabled === true && s.rights === 'approved' && s.technical === 'verified' && s.feed && s.url);
  return {
    async scheduled(event, env, ctx) {
      // Preserve the weather rotation and its existing execution context.
      await weather.scheduled(event, env, ctx);
      if (!active.length) return;
      // One source per tick, with no second cron trigger.
      const slot = Math.floor(event.scheduledTime / 300000) % active.length;
      await radar([active[slot]]).scheduled(event, env);
    },
    async fetch(request, env, ctx) {
      const path = new URL(request.url).pathname;
      if (path !== '/api/live-radar') return weather.fetch(request, env, ctx);
      if (request.method !== 'GET') return new Response('Method not allowed', {status:405});
      const headers = {'Cache-Control':'public, max-age=60','Access-Control-Allow-Origin':'https://islaviva-rd.pages.dev'};
      if (!active.length) return Response.json({status:'disabled',checked:null,items:[],health:{}},{headers});
      const response = await radar(active).fetch(request, env);
      const data = await response.json();
      const allowed = new Set(active.map(s => s.name));
      const now = Date.now();
      const items = (data.items || []).filter(x => allowed.has(x.source) && Number.isFinite(Date.parse(x.published)) && Date.parse(x.published)<=now && now-Date.parse(x.published)<86400000);
      return Response.json({...data,items,status:data.lastSuccess && now-Date.parse(data.lastSuccess)<3600000?'available':'stale'},{headers});
    }
  };
}
