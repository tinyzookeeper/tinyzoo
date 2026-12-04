---
"tinyzoo": patch
---

The e-mail about a new contact-form message now always names the website in its subject (for example "Nová zpráva od Jany: Poptávka · Web"), so a mailbox that hears from several websites can tell them apart. Replying still goes to the visitor. With no mail transport set up, the log now shows the sender and reply address next to each mail it could not send, so you can check the sender settings there. Building a shared app with the hosted templates no longer copies their demo photos into the build: the app never reads them, and they made the upload very large. The same build now pins the TypeScript the templates ask for, so a first build with no lockfile no longer takes a TypeScript version that Vue cannot use yet.
