<script lang="ts">
  let status = "connecting...";

  async function checkHealth() {
    try {
      const res = await fetch("/api/health");
      status = res.ok ? "server online" : "server error";
    } catch {
      status = "offline (local dev)";
    }
  }

  checkHealth();
</script>

<main>
  <h1>Barons of Sol</h1>
  <p>A web-based multiplayer solar system property trading game.</p>
  <p>API: {status}</p>
</main>

<style>
  main {
    font-family: system-ui, sans-serif;
    max-width: 40rem;
    margin: 4rem auto;
    padding: 0 1rem;
  }
</style>
