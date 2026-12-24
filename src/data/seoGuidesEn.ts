/**
 * English versions of the storefront guides and the size-calculator copy.
 *
 * One article per Arabic guide in seoGuides.ts: same headings, same sections,
 * same order and the same length, written in English for a shopper rather than
 * translated word for word. The Arabic file stays the Arabic page; nothing in
 * here changes the Arabic copy.
 *
 * Same rule as the Arabic file: nothing here invents shop policy. Delivery
 * times, shipping prices and the return window come from the shop settings and
 * from the owner.
 */

import type { SeoPageCopy } from './seoGuides';
import type { SeoGuide } from './seoGuides';

export const SEO_GUIDES_EN: Record<string, SeoGuide> = {
  'shoe-size-guide': {
    slug: 'shoe-size-guide',
    title: 'How to pick the right shoe size without trying it on | Outfit Zone',
    description:
      'A practical way to measure your foot and pick the right shoe size, and what to do when you land between two sizes.',
    h1: 'How to pick your shoe size',
    updated: '20 December 2026',
    intro: [
      'Most shoe returns are not about the model, they are about the size. And the number alone is not enough: a 42 in one brand is not a 42 in another, and a sports shoe does not fit like a classic one.',
      'What works is measuring your foot in centimetres and comparing that with the size chart on the product page, instead of relying on the number you are used to.',
    ],
    sections: [
      {
        h2: 'Measure your foot in a minute',
        paragraphs: [
          'Put a sheet of paper on the floor and stand against a wall for support. Stand on the paper and mark your longest toe (not the big toe, usually the one next to it) and mark the heel. Measure the distance in centimetres. Measure both feet, take the larger number, and measure at the end of the day because the foot spreads a little.',
        ],
        list: [
          'The paper goes on a hard floor, not on a carpet.',
          'Stand with your full weight, not on the edge of your foot.',
          'If the two feet differ, buy for the larger one.',
        ],
      },
      {
        h2: 'From centimetres to a size',
        paragraphs: [
          'Charts differ from brand to brand, but this range gives you a rough starting point: a 25 cm foot is usually a 40, 25.5 cm usually a 41, 26 cm usually a 41 or 42, 26.5 cm usually a 42, 27.5 cm usually a 43, 28 cm usually a 44, and 29 cm usually a 45.',
          'That is an estimate, not a rule, which is why the right move is to check the size chart written on the product page itself: that chart belongs to the model you are buying.',
        ],
      },
      {
        h2: 'Between two sizes: what to pick',
        paragraphs: [
          'If you like comfort for walking all day, take the larger one. If the shoe is a sports model worn with thick socks, take the larger one too. If it is a classic and you like it close, take the smaller one. Whichever you pick, message us on WhatsApp if it turns out wrong.',
        ],
      },
    ],
    faq: [
      {
        q: 'When should I measure my foot?',
        a: 'The end of the day is best, because the foot is a little wider then. Measure both feet and take the larger one.',
      },
      {
        q: 'Does the size differ between brands?',
        a: 'Yes. That is why the size chart on the product page beats a number you are used to.',
      },
      {
        q: 'What if the size turns out wrong?',
        a: 'If the size is not right, message us on WhatsApp and we will sort it with you.',
      },
    ],
  },

  'winter-jacket-guide': {
    slug: 'winter-jacket-guide',
    title: 'The winter jacket: how to choose the fabric and the weight | Outfit Zone',
    description:
      'The difference between light and heavy jackets, when to pick each one, and how to choose a size that leaves room for a layer underneath.',
    h1: 'The winter jacket: fabric, weight and size',
    updated: '20 December 2026',
    intro: [
      'The wrong jacket is not wrong because it is bad, it is wrong because it does not match how you will use it. A heavy jacket in mild weather leaves you unable to move, and a light jacket in real cold will not keep you warm.',
      'Before you choose, settle three things: how cold it gets where you are, what you will wear the jacket over, and where you will wear it.',
    ],
    sections: [
      {
        h2: 'Weight comes first',
        paragraphs: [
          'A light jacket goes over a T-shirt or a sweatshirt and works in mild weather and for nights out. A heavy jacket is worn on its own in winter, and if you wear something under it, keep that layer thin.',
        ],
        list: [
          'Light: mild weather, over another layer.',
          'Medium: an ordinary Egyptian winter, over a T-shirt.',
          'Heavy: real cold, worn on its own.',
        ],
      },
      {
        h2: 'What the fabric does',
        paragraphs: [
          'Synthetic fibres (polyester and nylon) block the wind and dry quickly, which is why they are common in sports jackets. Cotton is heavy and absorbs water, so it is not the best choice in rain. Wool keeps you warm without weight, but it asks for more care when washing.',
          'If the jacket is lined inside, the lining decides how warm it really is, not how the jacket looks from the outside.',
        ],
      },
      {
        h2: 'Sizing a jacket',
        paragraphs: [
          'A jacket has to allow the shoulder to move. If you will wear a hoodie or a sweatshirt under it, take one size up from your usual. If it goes over a T-shirt only, your usual size is enough. Try raising your arms in front of you: if the jacket pulls at the shoulder, it is too tight.',
        ],
      },
      {
        h2: 'Before you pay',
        paragraphs: [
          'Read the details on the product page (fabric and weight where they are listed), and compare the available sizes with yours. Orders are cash on delivery, with a look at the item before you pay.',
        ],
      },
    ],
    faq: [
      {
        q: 'How do I know the jacket is warm?',
        a: 'Look at the weight and the lining in the product details. The outside look alone is not proof of warmth.',
      },
      {
        q: 'Should I size up in a jacket?',
        a: 'If you will wear a hoodie or sweatshirt under it, yes. Over a T-shirt, your usual size.',
      },
      {
        q: 'Is the jacket good in the rain?',
        a: 'That depends on the fabric. Synthetic fibres handle rain better than cotton, and each model lists its own details on its page.',
      },
    ],
  },

  'cash-on-delivery-guide': {
    slug: 'cash-on-delivery-guide',
    title: 'Cash on delivery: the steps from order to your door | Outfit Zone',
    description:
      'What happens after you order: confirmation, shipping, a look at the item before you pay, and what to check when it arrives.',
    h1: 'Cash on delivery: what happens, step by step',
    updated: '20 December 2026',
    intro: [
      'Cash on delivery means you pay the courier when the order arrives, not online. That lowers the risk because you see the order before you pay, but there are steps you should know so the order arrives right.',
    ],
    sections: [
      {
        h2: 'From order to delivery',
        paragraphs: [
          'You order on the site and write your name, phone number and address. Someone then contacts you to confirm, and that confirmation is what sets the order moving. If the number is wrong or nobody answers, the order is delayed or cancelled.',
          'After confirmation the order is prepared and shipped, and the courier contacts you before delivery. At the door you receive the parcel, check the size you ordered, and then pay.',
        ],
        list: [
          'Write a phone number that is on and answered.',
          'Write the address in detail: the street and a nearby landmark.',
          'Check the size on the order before it goes out for shipping.',
        ],
      },
      {
        h2: 'When it arrives: what to check',
        paragraphs: [
          'Open the parcel and make sure the item is the one you ordered, the size is the one you wrote, and the colour is right. That look is your right before you pay, and it takes less than a minute.',
        ],
      },
      {
        h2: 'If the size is not right',
        paragraphs: [
          'If the size is not right, message us on WhatsApp and we will sort it with you. Message us on WhatsApp with the order number and the size you need, and we will tell you the steps.',
        ],
      },
    ],
    faq: [
      {
        q: 'When do I pay?',
        a: 'On delivery, to the courier, after you have looked at the order.',
      },
      {
        q: 'Can I open the order before paying?',
        a: 'Yes, a look at the item before you pay is available.',
      },
      {
        q: 'What if I am not there at delivery?',
        a: 'The courier contacts you before delivery. If you are not available, talk to them the same day to set another time.',
      },
    ],
  },
};

export const SEO_GUIDE_EN_SLUGS = Object.keys(SEO_GUIDES_EN);

export function getSeoGuideEn(slug: string): SeoGuide | null {
  const key = String(slug || '').trim().toLowerCase();
  return SEO_GUIDES_EN[key] || null;
}

export const SIZE_CALCULATOR_COPY_EN: SeoPageCopy = {
  title: 'Size calculator: estimate your size from height and weight | Outfit Zone',
  description:
    'An estimating calculator for your size from height, weight and shoe size, with a reminder that the chart on the product page is the final reference.',
  h1: 'Size calculator',
  intro: [
    'This calculator gives you a starting estimate for your size from your height and weight, and an approximate shoe size from your foot length. The result is a starting point, not a decision: every model differs in cut and fabric, and the size chart on the product page is the reference.',
  ],
  sections: [
    {
      h2: 'How the calculator works',
      paragraphs: [
        'It uses your height and weight to estimate an approximate top size, and your foot length in centimetres to estimate an approximate shoe size. Nothing is recorded and nothing is sent anywhere: all of the arithmetic happens in your browser.',
      ],
    },
    {
      h2: 'When to trust it, and when to check the chart',
      paragraphs: [
        'If the result lands close to the size you normally wear, the estimate is sensible. If it lands far away, recheck your measurement or read the chart on the product page. Loose cuts (oversized and loose) ask for a different size than a fitted one.',
      ],
    },
  ],
  faq: [
    {
      q: 'Does the calculator give my exact size?',
      a: 'No, it is an estimate. The final reference is the size chart on the product page.',
    },
    {
      q: 'Do you store my details?',
      a: 'No. The arithmetic happens in your browser and nothing is sent anywhere.',
    },
  ],
};
