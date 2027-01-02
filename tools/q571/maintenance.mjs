// Scheduled only. Separate per-environment DB. No public route or survey reader.
import {sweep} from "../q557/service.mjs";
export default {
  fetch(){return new Response(null,{status:404});},
  async scheduled(event,env){await sweep(env.DB,Date.now());}
};
