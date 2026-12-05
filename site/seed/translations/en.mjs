export default (h) => {
  const { id, item, p, doc, link, picture, video, img, a } = h
  const configCode = h.code.configCode
    .replace('// Pole pro editora, typovaný obsah pro web.', '// Fields for the editor, typed content for the website.')
    .replace('/aktuality/:slug', '/news/:slug')
  const pageCode = h.code.pageCode
    .replace('// news má typ News, odvozený z cms.config.ts', '// news is typed as News, inferred from cms.config.ts')

  return {
    pages: {
      home: {
        title: 'Home', slug: 'home',
        sections: [
          {
            id: id(), type: 'hero', eyebrow: null,
            heading: 'Feel at home editing your website.',
            text: 'Pick a template and in a few minutes you have your own website with its admin area. Change text and photos right on the page, just as visitors will see them.\nNeed a website made to measure? We build it with you, and it comes with tinyzoo too.',
            primaryLabel: 'Pick a template', primaryUrl: '/en/templates',
            secondaryLabel: 'Try the admin area', secondaryUrl: '/en/demo',
            video: video.link, image: null,
          },
          {
            id: id(), type: 'features', eyebrow: null,
            heading: 'Everything you need is close at hand.',
            text: 'Edit a page, write a news post or see who reads your website. The admin area speaks Czech, English and German, and works comfortably on your phone too.',
            items: [
              item({ title: 'Edit right on the page', text: 'Click a heading, price list or opening hours and type straight on the page. Move, copy or delete sections where they are, with undo always at hand.', animal: 'elephant' }),
              item({ title: 'Your own content types', text: 'Set up courses, branches or testimonials yourself in the admin area. Choose the fields you need and show the entries on a page straight away.', animal: 'turtle' }),
              item({ title: 'Who reads your website', text: 'See your visitors right in the admin area, without cookies and with no other tool. A short summary shows people as well as the pages AI assistants opened.', animal: 'owl' }),
              item({ title: 'Text, pictures and links', text: 'Write with headings and lists. Add a description to a picture and choose what stays visible when it is cropped. Find a link by the page title.', animal: 'bunny' }),
              item({ title: 'A page that fits your needs', text: 'Choose ready-made page sections, such as cards, questions and answers, or a video. See the preview alongside, including a phone view.', animal: 'bird' }),
              item({ title: 'Work on an article together', text: 'Write in the same article as a colleague. See where the other person is typing. Your changes will not overwrite each other.', animal: 'octopus' }),
              item({ title: 'Publish when you are ready', text: 'Publish an article straight away or choose a day and time. Version history lets you go back to an earlier version.', animal: 'frog' }),
              item({ title: 'Website messages in one place', text: 'Forms include spam protection and save every message in the admin area. Notifications arrive by email with your logo and colours, with a button to reply straight back.', animal: 'fox' }),
              item({ title: 'Your AI assistant can help', text: 'Connect Claude, ChatGPT or another assistant to your website, for example to draft a news post or check your texts. It signs in with your account and may only do what you allow.', animal: 'whale' }),
            ],
          },
          {
            id: id(), type: 'templates', eyebrow: 'Templates',
            heading: 'A website from a template, with its admin area from day one.',
            text: 'For a café, a hair salon, a tradesperson, a medical practice, a photographer or a sports club. Every template comes with sample content for you to replace, and most offer two or three looks.',
            buttonLabel: 'Request an invitation', buttonUrl: '/en/templates#invitation',
          },
          {
            id: id(), type: 'showcase', eyebrow: null,
            heading: 'Four small tasks from an ordinary day.',
            text: 'These short videos show the admin area in use. You can then try the same tasks yourself.',
            items: [
              item({ title: 'Add a link by the page title', text: 'Select some words and search for the page you want to link to. There is no need to copy its address.', video: video.link }),
              item({ title: 'Read a message from your website', text: 'A visitor fills in a form and the message appears in the admin area. An email lets you know it has arrived.', video: video.form }),
              item({ title: 'Edit an article or start with a copy', text: 'Browse the article list, open an article and edit it. You can also start a new article by copying an existing one.', video: video.duplicate }),
              item({ title: 'Add a second level to the menu', text: 'Place a page under another menu item. Visitors will then find it in a drop-down menu on your website.', video: video.menu }),
            ],
          },
          {
            id: id(), type: 'steps', eyebrow: null,
            heading: 'Made to measure: from planning together to your article.',
            items: [
              item({ title: 'We plan and build your website together', text: 'We talk through what your website needs to do and which content you will be changing. Then we build it around those needs.' }),
              item({ title: 'You get your own admin area', text: 'In tinyzoo you will find your pages, articles and picture library. This is where you look after your website content.' }),
              item({ title: 'Write and watch the preview', text: 'Add text and pictures, or put a page together from ready-made sections. See how it looks in the preview before you publish.' }),
              item({ title: 'Publish at the right time for you', text: 'Fill in any missing details and publish your finished content. Or choose the day and time it should appear on your website.' }),
            ],
          },
          {
            id: id(), type: 'cta', heading: 'Try editing an article of your own.',
            text: 'Feel free to experiment in the demo admin area. We reset it every night. Want your own website from a template? Ask for an invitation.',
            primaryLabel: 'Open the demo', primaryUrl: '/en/demo', secondaryLabel: 'Request an invitation', secondaryUrl: '/en/templates#invitation', animal: 'fox',
          },
          {
            id: id(), type: 'faq', heading: 'Before you start editing',
            text: 'A few answers to questions you may have.',
            items: [
              item({ question: 'Do I need training first?', answer: 'You can open the demo and try writing your first article straight away. The demo page has a few specific tasks to try. If you lose your way, please tell us.' }),
              item({ question: 'Can I break anything while trying it?', answer: 'The demo admin area is there for you to experiment. We reset it every night, so you cannot break anything permanently. Your changes will not stay there either. On your own website, you can preview unfinished content before publishing.' }),
              item({ question: 'What if two of us edit the same article?', answer: 'You can write in it at the same time. Each of you can see where the other is typing, and your changes will not overwrite each other.' }),
              item({ question: 'Can I go back to an earlier version?', answer: 'Yes. Version history lets you restore an earlier version of your content at any time. When editing right on the page, you also have undo and redo.' }),
              item({ question: 'How do I quickly find an older article?', answer: 'Press ⌘K (Ctrl+K on Windows) or click Search and type any word from the article. Search finds drafts too and copes with typos.' }),
              item({ question: 'Does the admin area work on a phone?', answer: 'Yes. You can edit text and pages on your phone too. One tap next to Save opens the preview, where you can make changes and save straight away.' }),
              item({ question: 'Is tinyzoo finished? Can I try it yet?', answer: 'Yes. The demo is open to everyone and resets every night. tinyzoo already runs our clients’ websites and has over 4,000 automated tests. You can try a website from a template in our pilot, which opens invitation by invitation.' }),
              item({ question: 'What if I need something extra?', answer: 'You can add a lot yourself: set up your own content types, such as courses, price lists or testimonials, right in the admin area and show them on a page. Whatever a template cannot do, we talk through with you and build to measure.' }),
              item({ question: 'How do I get a website from a template?', answer: 'Fill in the short form on the Templates page. We send invitations by email, a few at a time. With an invitation, you pick a template, name your website and get an address like your-name.tinyzoo.site.' }),
              item({ question: 'Do I need a cookie banner for visitor statistics?', answer: 'No. By default, visits are counted without cookies, so you do not need a banner just for statistics. If your website uses a cookie banner, statistics follow each visitor’s choice.' }),
            ],
          },
        ],
        metaDescription: 'tinyzoo is the admin area for your website. Edit text right on the page, write news and see who visits. Pick a template, or let us build your website.',
      },
      plany: {
        title: 'Roadmap', slug: 'roadmap',
        sections: [
          {
            id: id(), type: 'roadmap', eyebrow: null,
            heading: 'What’s ready and what’s coming.',
            text: 'Your feedback from trying the demo or editing your website helps us decide what to work on next.',
            note: 'Tell us what takes the most time when you look after your website.',
          },
          {
            id: id(), type: 'cta', heading: 'What would help you?',
            text: 'Try the tinyzoo demo or tell us what you need when editing your website. Your experience will help us choose the next steps.',
            primaryLabel: 'Try the demo', primaryUrl: '/en/demo', secondaryLabel: 'Tell us what you need', secondaryUrl: '/en/feedback', animal: 'fox',
          },
        ],
        metaDescription: 'What tinyzoo can do, what we are working on now and what comes next.',
      },
      demo: {
        title: 'Try the admin area', slug: 'demo',
        sections: [{
          id: id(), type: 'demo', heading: 'Try editing a website.',
          text: 'The demo is open to everyone. Sign in with the details on this page and start editing. We reset it every night, so you cannot break anything permanently. Your work will not stay here either. Here are a few tasks to get you started.',
          tips: [
            item({ text: 'Write a short news post with a heading and a list. Add a picture and its description, then choose which part should stay visible when it is cropped.' }),
            item({ text: 'Select a few words and add a link. Find the page you want to link to by its title.' }),
            item({ text: 'Add a ready-made section to a page and drag it into place. Check the preview in the phone view too.' }),
            item({ text: 'Prepare an article and schedule it to go live tomorrow morning.' }),
            item({ text: 'Open the same article in two windows. Take turns typing in each and watch where the changes appear.' }),
            item({ text: 'Find the messages from a website form and download them as a spreadsheet for Excel.' }),
            item({ text: 'Open the home page and click into its heading right in the preview. Rewrite it, move one section further down and undo it.' }),
            item({ text: 'Open Visitors and switch between the simple and detailed views.' }),
          ],
        }],
        metaDescription: 'Try the tinyzoo admin area. Write a news post, edit a page and check the preview. We reset the demo every night.',
      },
      'zpetna-vazba': {
        title: 'Feedback', slug: 'feedback',
        sections: [{
          id: id(), type: 'feedback', heading: 'How did you get on with tinyzoo?',
          text: 'Tell us what felt easy, where you got stuck or what was missing. Even a small observation from a single task helps. Your experience helps us choose what to improve next.',
        }],
        metaDescription: 'Tried tinyzoo? Tell us what went well while editing and where you got stuck.',
      },
      'pro-vyvojare': {
        title: 'For developers', slug: 'developers',
        sections: [
          {
            id: id(), type: 'hero', eyebrow: null,
            heading: 'Content management inside Nuxt.',
            text: 'We build client websites in Nuxt. Each website also needs a place where the client can look after content. That is why we are developing tinyzoo: a CMS with a TypeScript model and an admin area in Czech, English or German.\nThe website and content management run in one application. One project, one deployment.',
            primaryLabel: 'Try the admin area', primaryUrl: '/en/demo',
            secondaryLabel: 'What\'s coming', secondaryUrl: '/en/roadmap',
            video: video.duplicate, image: null,
          },
          {
            id: id(), type: 'code', eyebrow: null,
            heading: 'Start with the content your website needs.',
            text: 'Define articles, page blocks and forms in cms.config.ts. The model generates the admin area. A generated client file carries the types through to your Vue templates. tinyzoo is a Nuxt layer and module that runs directly in your application.',
            files: [item({ name: 'cms.config.ts', code: configCode }), item({ name: 'pages/news/[slug].vue', code: pageCode })],
            chips: 'defineEntity(), defineBlock(), definePages(), defineForm(), f.list()',
          },
          {
            id: id(), type: 'steps', eyebrow: null,
            heading: 'From the first command to managing content.',
            items: [
              item({ title: 'Create a project', text: 'The pnpm create tinyzoo command asks for the languages, the parts of the site and the demo content, and sets up the project foundation. Carry on building your website in Nuxt.', command: 'pnpm create tinyzoo' }),
              item({ title: 'Define the content', text: 'Describe the content your client will edit in cms.config.ts. Their admin area is generated from the model.', command: 'pnpm db:generate' }),
              item({ title: 'Deploy the application', text: 'tinyzoo uses Node and Postgres. We deploy with Pushbase. The website and admin area deploy together.', command: 'pnpm build' }),
              item({ title: 'Walk through the website with your client', text: 'Try editing content, using the live preview and scheduling publication together. It is a chance to see how the content setup works for your client.' }),
            ],
          },
          {
            id: id(), type: 'faq', heading: 'Developer questions',
            items: [
              item({ question: 'What does tinyzoo already include?', answer: 'Pages built from blocks, lists within blocks and forms with spam protection. Also menus with subitems, redirects, SEO fields, a sitemap, a cookie banner and translations. The media library generates smaller image sizes right after upload. Editing includes on-page editing in the preview, real-time collaborative writing, scheduled publishing and version history. Visitors and editors can search the content, and search copes with typos. Copy a live website’s content with tinyzoo pull, fill a new website with tinyzoo push and back up the whole site with tinyzoo backup. Every page has a Markdown copy for AI tools, and the website has an llms.txt.' }),
              item({ question: 'What if we need something extra?', answer: 'Your client can set up simpler lists as their own content types, and the tinyzoo model command saves them into your code too. Bigger features we write as modules. Tell us what your website needs.' }),
              item({ question: 'How do we access the content?', answer: 'Content is stored in standard Postgres tables. There is also a content API described in OpenAPI. In Vue templates, you work with types from the generated client file. Every website also has an MCP server: an AI assistant signs in to it with OAuth, with the rights of the person who connected it.' }),
              item({ question: 'Who handles maintenance?', answer: 'We handle development and fixes ourselves. We update one package across our websites, and Keeper watches all of them: every minute it checks that they are up, and shows which tinyzoo version each one runs. tinyzoo has over 4,000 automated tests and already runs our clients’ websites.' }),
            ],
          },
          {
            id: id(), type: 'cta', heading: 'See the website through an editor’s eyes.',
            text: 'Try editing an article and checking the preview. Then tell us how you got on and what you would need for your own website.',
            primaryLabel: 'Try the admin area', primaryUrl: '/en/demo', secondaryLabel: 'Share your thoughts', secondaryUrl: '/en/feedback', animal: 'frog',
          },
        ],
        metaDescription: 'tinyzoo for Nuxt websites: a TypeScript content model, an admin area in Czech, English or German, and types through to Vue templates. Explore the content model and API.',
      },
      sablony: {
        title: 'Templates', slug: 'templates',
        sections: [
          {
            id: id(), type: 'hero', eyebrow: 'Invite-only pilot',
            heading: 'Your own website from a template. Edited right on the page.',
            text: 'Choose a template and a look, name your website, and a few minutes later it is live at its own address. Then replace the sample text and photos with your own, just as visitors will see them.',
            primaryLabel: 'Request an invitation', primaryUrl: '#invitation',
            secondaryLabel: 'Try the admin area', secondaryUrl: '/en/demo',
            video: null, image: h.salonImage,
          },
          {
            id: id(), type: 'steps', eyebrow: 'How it works',
            heading: 'Three steps to your own website.',
            items: [
              item({ title: 'Choose a template', text: 'Browse the templates by field and pick the look that suits you. You can change the colours and look any time in the settings, and your content stays as it is.', command: null }),
              item({ title: 'Name your website', text: 'We suggest an address from the name, such as cafe-by-the-bridge.tinyzoo.site. You can adjust it as you like.', command: null }),
              item({ title: 'Start editing', text: 'Your website comes with sample content. Open the admin area with your tinyzoo account, with no second password, and replace it with your own.', command: null }),
            ],
          },
          {
            id: id(), type: 'templates', eyebrow: 'Templates',
            heading: 'Choose where to start.',
            text: 'Each template has its own pages, lists and sample content for its field, from cafés and salons to trades, photographers and clubs. Most come in two or three looks.',
            buttonLabel: 'Request an invitation', buttonUrl: '#invitation',
          },
          {
            id: id(), type: 'features', eyebrow: 'What you get',
            heading: 'A website you can look after yourself.', text: null,
            items: [
              item({ title: 'Edit right on the page', text: 'Click a heading, price or opening hours and type. Add, move or delete parts of the page where they are, on your phone too.', animal: 'elephant' }),
              item({ title: 'Content your way', text: 'Is something missing from your template, like a course price list or testimonials? Set up your own content type, shape the card in the preview and show it on a page.', animal: 'turtle' }),
              item({ title: 'Your look, colours and emails', text: 'Switch the look and colours in your website’s settings while your content stays put. Emails from your website, including form notices and invitations, carry your logo and colours.', animal: 'bunny' }),
              item({ title: 'Spam-protected forms', text: 'Visitor messages and enquiries come with spam protection, stay saved in the admin area and send you an email with a button to reply straight back.', animal: 'fox' }),
              item({ title: 'Visitor numbers without cookies', text: 'See how many people read your website and where they came from, right in the admin area. Visits are counted without cookies and with no other tool.', animal: 'owl' }),
              item({ title: 'Clear for search engines and AI assistants', text: 'Your website comes with an automatic sitemap and a clean text copy of every page for AI assistants. In the settings you choose which robots may read it.', animal: 'bird' }),
            ],
          },
          {
            id: id(), type: 'faq', heading: 'Questions about the pilot', text: null,
            items: [
              item({ question: 'Why by invitation?', answer: 'The hosted tinyzoo is starting small. We want to help everyone we invite with their first steps.' }),
              item({ question: 'I already have an account. Where do I sign in?', answer: 'At account.tinyzoo.dev. You will find your websites there and can open the admin area of each one with no second password.' }),
              item({ question: 'Do I need a developer?', answer: 'No. You choose, name and edit the template yourself. If you want a website made to measure, we build it with you.' }),
              item({ question: 'Can I try it first?', answer: 'Yes. The admin area is open in the demo, with no invitation and no sign-up.' }),
              item({ question: 'Can I invite colleagues to the admin area?', answer: 'Yes. Invite them by email and choose each person’s role according to what they may edit and publish.' }),
              item({ question: 'What about backups?', answer: 'Your content keeps version history, so you can restore an earlier version of a page any time. We also back up the hosted website’s database regularly.' }),
              item({ question: 'My website is somewhere else. Can you move it?', answer: 'Say so in the form, with your website’s address. We will get back to you by email to talk it through.' }),
            ],
          },
          {
            id: id(), type: 'invitation', eyebrow: 'Invite-only pilot',
            heading: 'Ask for an invitation.',
            text: 'Tell us a little about your website. Your request comes to us by email, and we send invitations out a few at a time.',
            points: [
              item({ text: 'A website at your-name.tinyzoo.site' }),
              item({ text: 'A template with sample content for your field' }),
              item({ text: 'An admin area in Czech, English and German' }),
              item({ text: 'One account for all your websites' }),
            ],
          },
        ],
        metaTitle: 'A website from a template · tinyzoo',
        metaDescription: 'Choose from 20 templates, name your website and edit it right on the page. The hosted tinyzoo is now in an invite-only pilot.',
      },
    },
    navigation: {
      main: [link('Templates', '/en/templates'), link('Roadmap', '/en/roadmap'), link('News', '/en/news'), link('For developers', '/en/developers'), link('Get in touch', '/en/feedback')],
      footer: [link('Home', '/en'), link('Templates', '/en/templates'), link('Roadmap', '/en/roadmap'), link('Try the admin area', '/en/demo'), link('News', '/en/news'), link('For developers', '/en/developers'), link('Get in touch', '/en/feedback'), link('Design system', '/en/design-system'), link('Edit this website', '/admin')],
    },
    settings: {
      tagline: 'Feel at home editing your website.',
      footerNote: 'We are now launching websites from templates in an invite-only pilot. You can try the admin area right away in the demo.',
      metaDescription: 'tinyzoo is the admin area for your website. Edit text right on the page, write news and see who visits. Pick a template, or let us build your website.',
    },
  }
}
