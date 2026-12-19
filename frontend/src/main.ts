import { createPinia } from "pinia";
import { createApp } from "vue";
import App from "./App.vue";
import { createAppRouter } from "./router";
import { bindSession } from "./session";
import "./styles/tokens.css";
import "./styles/base.css";

const app = createApp(App);
app.use(createPinia());
const router = createAppRouter();
bindSession(router);
app.use(router);
app.mount("#app");
