import { createApp } from "./app";
import { env } from "./config/env";

process.env.TZ = "Asia/Colombo";

createApp().listen(env.PORT, () => {
  console.log(`API listening on :${env.PORT}`);
});
