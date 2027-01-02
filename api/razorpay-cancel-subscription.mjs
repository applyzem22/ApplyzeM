import handler from "../netlify/functions/razorpay-cancel-subscription.mjs";
import { adapt } from "./_adapter.mjs";
export default adapt(handler);
