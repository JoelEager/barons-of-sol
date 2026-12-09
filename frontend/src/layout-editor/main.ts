import "@fontsource/orbitron/700.css";
import "@fontsource/exo-2/400.css";
import "@fontsource/exo-2/600.css";
import "../theme.css";
import { mount } from "svelte";
import LayoutEditor from "../../../dev/layout-editor/LayoutEditor.svelte";

document.body.classList.add("game-active");

const app = mount(LayoutEditor, { target: document.getElementById("app")! });

export default app;
