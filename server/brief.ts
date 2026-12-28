// What a request to AI may contain. Any wish in any words passes, also the name of an artist, a genre or a song:
// the instructions of each task tell the model to take the style and to write new music.
// Links, mail addresses and names of files are private or useless for a model without the internet, so they stay here.
const outside = /:\/\/|@|\\|\bwww\.|(?:^|\s)\/\w|\b[a-z]:\/|[\p{L}\d-]\.(?:com|net|org|info|io|app|dev|tv|fm|co|ai|gg|me|ua|uk|eu|de|pl|ru|укр|wav|mp3|flac|ogg|aiff?|midi?|zip|json|txt|pdf|docx?|sqlite|env)(?![\p{L}\d])/iu;

export function safeBrief(prompt: string): boolean {
  const text = prompt.normalize('NFKC');
  return !!text.trim() && !outside.test(text);
}
