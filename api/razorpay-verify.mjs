import handler from "../netlify/functions/razorpay-verify.mjs";
import { adapt } from "./_adapter.mjs";
export default adapt(handler);
