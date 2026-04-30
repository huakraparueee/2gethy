import { FormEvent, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import viteLogo from "./assets/vite.svg";
import tauriLogo from "./assets/tauri.svg";
import typescriptLogo from "./assets/typescript.svg";

function App() {
  const [name, setName] = useState("");
  const [greetMsg, setGreetMsg] = useState("");

  async function greet(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const message = await invoke<string>("greet", { name });
    setGreetMsg(message);
  }

  return (
    <main className="container">
      <h1>Welcome to Tauri</h1>

      <div className="row">
        <a href="https://vite.dev" target="_blank" rel="noreferrer">
          <img src={viteLogo} className="logo vite" alt="Vite logo" />
        </a>
        <a href="https://tauri.app" target="_blank" rel="noreferrer">
          <img src={tauriLogo} className="logo tauri" alt="Tauri logo" />
        </a>
        <a href="https://www.typescriptlang.org/docs" target="_blank" rel="noreferrer">
          <img src={typescriptLogo} className="logo typescript" alt="TypeScript logo" />
        </a>
      </div>

      <p>Click on the Tauri logo to learn more about the framework</p>

      <form className="row" onSubmit={greet}>
        <input
          id="greet-input"
          onChange={(e) => setName(e.currentTarget.value)}
          placeholder="Enter a name..."
          value={name}
        />
        <button type="submit">Greet</button>
      </form>

      <p>{greetMsg}</p>
    </main>
  );
}

export default App;
