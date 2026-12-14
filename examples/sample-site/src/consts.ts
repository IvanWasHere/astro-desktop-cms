// Global site settings. Edited by hand or from AstroForge → Settings.
export const SITE_TITLE = 'Acme Journal';
export const SITE_DESCRIPTION = 'News, guides and releases from the Acme team.';

export const SITE = {
  postsPerPage: 6, // shown on the blog index
  showAuthors: true,
  analyticsId: import.meta.env.PUBLIC_ANALYTICS_ID,
  nav: [
    { label: 'Home', href: '/' },
    { label: 'Blog', href: '/blog/' },
    { label: 'About', href: '/about/' },
  ],
  footer: {
    copyright: '© 2026 Acme Inc.',
    showRss: true,
  },
};
