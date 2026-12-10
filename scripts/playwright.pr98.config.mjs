import base from './playwright.config.mjs';
const args = [...base.use.launchOptions.args, '--mute-audio'];
export default {
  ...base,
  use: { ...base.use, launchOptions: { ...base.use.launchOptions, args } },
  projects: base.projects.map((p) => ({ ...p, use: { ...p.use, launchOptions: { args } } })),
};
