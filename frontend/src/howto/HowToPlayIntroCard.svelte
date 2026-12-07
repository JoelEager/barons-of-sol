<script lang="ts">
  interface Props {
    onOpenRules: () => void;
    onDismiss: () => void;
  }

  let { onOpenRules, onDismiss }: Props = $props();
</script>

<aside class="intro-card bos-panel" aria-label="Quick start">
  <button type="button" class="dismiss" aria-label="Dismiss quick start" onclick={onDismiss}>✕</button>
  <p class="lead">New here?</p>
  <ul>
    <li>Buy deeds, collect rent, and be the last player standing.</li>
    <li>Roll to move, and refuel whenever you can.</li>
    <li>You can lose by going bankrupt or by getting stranded without fuel.</li>
  </ul>
  <button type="button" class="rules-link" onclick={onOpenRules}>Read the rules</button>
</aside>

<style>
  .intro-card {
    position: relative;
    padding: 0.65rem 0.75rem 0.7rem;
    margin: 0.65rem 0 0;
    font-size: 0.82rem;
    line-height: 1.4;
  }
  .lead {
    margin: 0 0 0.35rem;
    font-weight: 600;
    color: var(--bos-neon-cyan);
  }
  ul {
    margin: 0 0 0.5rem;
    padding-left: 1.1rem;
  }
  li + li {
    margin-top: 0.25rem;
  }
  .rules-link {
    font: inherit;
    font-size: 0.8rem;
    font-weight: 600;
    color: var(--bos-neon-cyan);
    background: none;
    border: none;
    padding: 0;
    cursor: pointer;
    text-decoration: underline;
    text-underline-offset: 0.15em;
    min-height: 2.25rem;
  }
  .rules-link:focus-visible {
    outline: 2px solid var(--bos-focus);
    outline-offset: 2px;
  }
  .dismiss {
    position: absolute;
    top: 0.35rem;
    right: 0.35rem;
    border: none;
    background: rgba(12, 20, 36, 0.85);
    color: var(--bos-text-muted);
    width: 2rem;
    height: 2rem;
    border-radius: var(--bos-radius-sm);
    cursor: pointer;
    font: inherit;
    line-height: 1;
  }
  .dismiss:focus-visible {
    outline: 2px solid var(--bos-focus);
    outline-offset: 2px;
  }
</style>