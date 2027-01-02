import handler from "../netlify/functions/auto-apply-quota.mjs";
import { adapt } from "./_adapter.mjs";
export default adapt(handler);
