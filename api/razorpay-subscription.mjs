import handler from "../netlify/functions/razorpay-subscription.mjs";
import { adapt } from "./_adapter.mjs";
export default adapt(handler);
