// versions.js — every Bible version the app can name: window.BIBLES, in the order they are listed everywhere.
//
//   id     as the server, the record and store.js know it
//   label  how it is named to the reader, in a button or a line ("NIrV" is not its id in capitals)
//   name   in full, beside the label where there is room
//   free   in the public domain
//   link   for a version whose licence asks for a way to its owner wherever its words are shown: { text, href }
// Which of them can be had right now is the server's to say (VerseStore.available in store.js). No Bible text is in here.
(function () {
  'use strict';

  const BIBLICA = { text: 'Biblica', href: 'https://www.biblica.com/' };

  window.BIBLES = [
    { id: 'esv', label: 'ESV', name: 'English Standard Version' },
    { id: 'niv', label: 'NIV', name: 'New International Version', link: BIBLICA },
    { id: 'nlt', label: 'NLT', name: 'New Living Translation' },
    { id: 'nasb', label: 'NASB', name: 'New American Standard Bible' },
    { id: 'kjv', label: 'KJV', name: 'King James Version', free: true },
    { id: 'nasb95', label: 'NASB95', name: 'New American Standard Bible 1995' },
    { id: 'amp', label: 'AMP', name: 'Amplified Bible' },
    { id: 'nirv', label: 'NIrV', name: 'New International Reader\'s Version', link: BIBLICA },
    { id: 'bsb', label: 'BSB', name: 'Berean Standard Bible' },
    { id: 'web', label: 'WEB', name: 'World English Bible', free: true },
    { id: 'asv', label: 'ASV', name: 'American Standard Version', free: true },
  ];
})();
