/**
 * 6 Distinct AI Big Brother Housemates.
 * Each has layered sprite appearance keys, personality traits, flaws, hidden agenda,
 * starting room, needs, and initial directional relationships.
 */

export const INITIAL_HOUSEMATES = [
  {
    id: 'marco',
    name: 'Marco',
    age: 27,
    archetype: 'Charismatic Chef',
    accentColor: '#f59e0b',
    bio: 'Warm, loud, and feeds the whole house—while quietly keeping tabs on who owes him favours.',
    flaw: 'Gets territorial in the kitchen and hates feeling unappreciated.',
    hiddenAgenda: 'Build a tight 3-person alliance through comfort food, then blindside Viktor.',
    appearance: {
      skin: 'olive',
      hairStyle: 'slick',
      hairColor: '#2c1e16',
      outfitStyle: 'hoodie',
      outfitPrimary: '#d97706',
      outfitSecondary: '#fef3c7',
      pantsColor: '#2d3748'
    },
    bodyShape: { chest_size: 0, hips_size: 0, waist: 0, build: 0, height: 1.0 },
    startRoom: 'kitchen',
    needs: { energy: 82, hunger: 74, mood: 78 },
    relationships: {
      elena:  { trust: 48, attraction: 35, rivalry: 28 },
      devon:  { trust: 68, attraction: 12, rivalry: 10 },
      sora:   { trust: 52, attraction: 18, rivalry: 24 },
      camila: { trust: 62, attraction: 64, rivalry: 15 },
      viktor: { trust: 36, attraction: 8,  rivalry: 58 }
    }
  },
  {
    id: 'elena',
    name: 'Elena',
    age: 25,
    archetype: 'Sharp Influencer',
    accentColor: '#ec4899',
    bio: 'Quick-witted, observant, and lives for late-night gossip on the living room sofa.',
    flaw: 'Cannot resist stirring the pot when she feels out of the loop.',
    hiddenAgenda: 'Turn Camila and Sora against each other so nobody notices she is running the house.',
    appearance: {
      skin: 'fair',
      hairStyle: 'long_wavy',
      hairColor: '#c08457',
      outfitStyle: 'dress',
      outfitPrimary: '#db2777',
      outfitSecondary: '#fbcfe8',
      pantsColor: '#1f2937'
    },
    bodyShape: { chest_size: 0, hips_size: 0, waist: 0, build: 0, height: 1.0 },
    startRoom: 'living_room',
    needs: { energy: 76, hunger: 68, mood: 72 },
    relationships: {
      marco:  { trust: 50, attraction: 38, rivalry: 26 },
      devon:  { trust: 58, attraction: 42, rivalry: 14 },
      sora:   { trust: 34, attraction: 10, rivalry: 62 },
      camila: { trust: 64, attraction: 22, rivalry: 30 },
      viktor: { trust: 40, attraction: 20, rivalry: 48 }
    }
  },
  {
    id: 'devon',
    name: 'Devon',
    age: 30,
    archetype: 'Chill Musician',
    accentColor: '#38bdf8',
    bio: 'Easygoing night owl who defuses tension with dry humour and hangs out by the pool.',
    flaw: 'Avoids picking sides until people accuse him of being two-faced.',
    hiddenAgenda: 'Stay everyone\'s second-favourite housemate so he never touches the nomination block.',
    appearance: {
      skin: 'deep',
      hairStyle: 'curly',
      hairColor: '#1a1514',
      outfitStyle: 'sweater',
      outfitPrimary: '#0284c7',
      outfitSecondary: '#bae6fd',
      pantsColor: '#334155'
    },
    bodyShape: { chest_size: 0, hips_size: 0, waist: 0, build: 0, height: 1.0 },
    startRoom: 'garden',
    needs: { energy: 70, hunger: 72, mood: 82 },
    relationships: {
      marco:  { trust: 66, attraction: 10, rivalry: 12 },
      elena:  { trust: 54, attraction: 45, rivalry: 18 },
      sora:   { trust: 60, attraction: 28, rivalry: 15 },
      camila: { trust: 58, attraction: 52, rivalry: 16 },
      viktor: { trust: 44, attraction: 6,  rivalry: 38 }
    }
  },
  {
    id: 'sora',
    name: 'Sora',
    age: 24,
    archetype: 'Competitive Strategist',
    accentColor: '#a855f7',
    bio: 'Treats Big Brother like a high-stakes tournament. Quiet in groups, deadly in whispers.',
    flaw: 'Overthinks casual remarks and assumes everyone is plotting against her.',
    hiddenAgenda: 'Expose Elena\'s gossip trail and lock in a secret final-two deal with Devon.',
    appearance: {
      skin: 'light',
      hairStyle: 'bob',
      hairColor: '#1e1b4b',
      outfitStyle: 'jacket',
      outfitPrimary: '#7c3aed',
      outfitSecondary: '#e9d5ff',
      pantsColor: '#18181b'
    },
    bodyShape: { chest_size: 0, hips_size: 0, waist: 0, build: 0, height: 1.0 },
    startRoom: 'living_room',
    needs: { energy: 84, hunger: 66, mood: 68 },
    relationships: {
      marco:  { trust: 48, attraction: 14, rivalry: 30 },
      elena:  { trust: 28, attraction: 8,  rivalry: 68 },
      devon:  { trust: 64, attraction: 30, rivalry: 12 },
      camila: { trust: 46, attraction: 16, rivalry: 34 },
      viktor: { trust: 52, attraction: 12, rivalry: 26 }
    }
  },
  {
    id: 'camila',
    name: 'Camila',
    age: 28,
    archetype: 'Flirty Wildcard',
    accentColor: '#fb7185',
    bio: 'Magnetic bartender who thrives on late-night poolside chats, chemistry, and bold moves.',
    flaw: 'Flirts impulsively and holds a volcanic grudge if someone talks behind her back.',
    hiddenAgenda: 'Keep Marco charmed while testing whether Devon is actually loyal.',
    appearance: {
      skin: 'tan',
      hairStyle: 'ponytail',
      hairColor: '#3b1d14',
      outfitStyle: 'tank',
      outfitPrimary: '#e11d48',
      outfitSecondary: '#fecdd3',
      pantsColor: '#1e293b'
    },
    bodyShape: { chest_size: 0, hips_size: 0, waist: 0, build: 0, height: 1.0 },
    startRoom: 'garden',
    needs: { energy: 78, hunger: 70, mood: 80 },
    relationships: {
      marco:  { trust: 60, attraction: 68, rivalry: 14 },
      elena:  { trust: 56, attraction: 18, rivalry: 34 },
      devon:  { trust: 60, attraction: 54, rivalry: 16 },
      sora:   { trust: 42, attraction: 14, rivalry: 36 },
      viktor: { trust: 38, attraction: 32, rivalry: 44 }
    }
  },
  {
    id: 'viktor',
    name: 'Viktor',
    age: 32,
    archetype: 'Blunt Coach',
    accentColor: '#22c55e',
    bio: 'Disciplined, intense, and brutally direct. Says to your face what others whisper.',
    flaw: 'Zero patience for messiness, gossip, or fake politeness.',
    hiddenAgenda: 'Call out the schemers publicly and win respect through sheer honesty.',
    appearance: {
      skin: 'fair_warm',
      hairStyle: 'spiky',
      hairColor: '#855e36',
      outfitStyle: 'blazer',
      outfitPrimary: '#15803d',
      outfitSecondary: '#dcfce7',
      pantsColor: '#1c1917'
    },
    bodyShape: { chest_size: 0, hips_size: 0, waist: 0, build: 0, height: 1.0 },
    startRoom: 'kitchen',
    needs: { energy: 88, hunger: 62, mood: 66 },
    relationships: {
      marco:  { trust: 34, attraction: 6,  rivalry: 60 },
      elena:  { trust: 36, attraction: 18, rivalry: 52 },
      devon:  { trust: 46, attraction: 8,  rivalry: 36 },
      sora:   { trust: 56, attraction: 12, rivalry: 22 },
      camila: { trust: 40, attraction: 30, rivalry: 42 }
    }
  }
];
