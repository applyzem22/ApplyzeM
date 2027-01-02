import handler from "../netlify/functions/subscription-status.mjs";
import { adapt } from "./_adapter.mjs";
export default adapt(handler);
