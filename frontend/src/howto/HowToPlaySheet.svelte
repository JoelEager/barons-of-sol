<script lang="ts">
  import { tick } from "svelte";
  import ModalSheet from "../layout/ModalSheet.svelte";
  import {
    buildHowToSections,
    parseHowToText,
    type HowToSectionId,
  } from "./howToSections";

  interface Props {
    open: boolean;
    scrollTo?: HowToSectionId;
    onClose: () => void;
  }

  let { open, scrollTo, onClose }: Props = $props();

  let panelEl: HTMLDivElement | undefined = $state();

  const sections = buildHowToSections();

  function scrollSection(id: HowToSectionId) {
    const el = panelEl?.querySelector<HTMLElement>(`#howto-${id}`);
    el?.scrollIntoView?.({ block: "start" });
  }

  $effect(() => {
    if (open && scrollTo) void tick().then(() => scrollSection(scrollTo));
  });
</script>

{#snippet richText(text: string)}
  {#each parseHowToText(text) as seg, i (i)}{#if seg.em}<em>{seg.text}</em>{:else}{seg.text}{/if}{/each}
{/snippet}

<ModalSheet
  {open}
  bind:panelEl
  title="How to Play"
  titleId="howto-title"
  closeLabel="Close how to play"
  width="26rem"
  maxHeight="min(85dvh, 36rem)"
  mobileMaxHeight="min(88dvh, 40rem)"
  bodyFontSize="0.88rem"
  {onClose}
>
      {#each sections as section (section.id)}
        <section id="howto-{section.id}" class="block" aria-labelledby={section.title ? `howto-h-${section.id}` : undefined}>
          {#if section.title}
            <h3 id="howto-h-{section.id}">{section.title}</h3>
          {/if}
          {#each section.body ?? [] as paragraph, i (i)}
            <p>{@render richText(paragraph)}</p>
          {/each}
          {#if section.bullets}
            <ul>
              {#each section.bullets as item, i (i)}
                <li>{@render richText(item)}</li>
              {/each}
            </ul>
          {/if}
        </section>
      {/each}
</ModalSheet>

<style>
  .block + .block {
    margin-top: 1rem;
    padding-top: 1rem;
    border-top: 1px solid var(--bos-border);
  }
  .block h3 {
    margin: 0 0 0.4rem;
    font-size: 0.92rem;
    color: var(--bos-neon-cyan);
  }
  .block p {
    margin: 0;
  }
  .block p + p {
    margin-top: 0.35rem;
  }
  .block ul {
    margin: 0.35rem 0 0;
    padding-left: 1.15rem;
  }
  .block li + li {
    margin-top: 0.35rem;
  }
</style>
