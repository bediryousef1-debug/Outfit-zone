// One source for the meta description of each static storefront page and for the
// policy pages' copy.
//
// The React app and the server-rendered HTML both read from here, so a page's
// description is the same before and after hydration instead of drifting apart
// in two files.

export const PAGE_DESCRIPTIONS_AR: Record<string, string> = {
  '/': 'Outfit Zone متجر أحذية وسنيكرز وملابس رجالي في مصر. أحذية من مقاس 38، سنيكرز وملابس مختارة، الدفع عند الاستلام ومعاينة المنتج قبل الدفع.',
  '/products': 'تصفح أحذية وسنيكرز وملابس Outfit Zone الرجالي في مصر: موديلات مختارة بمقاسات حقيقية وصور للمنتج نفسه، مع الدفع عند الاستلام.',
  '/about': 'تعرف على Outfit Zone: متجر مصري للأحذية والسنيكرز والملابس الرجالي بمقاسات حقيقية وصور للمنتج نفسه.',
  '/contact': 'تواصل مع Outfit Zone للاستفسار عن المنتجات والمقاسات والطلبات.',
};

export const PAGE_DESCRIPTIONS_EN: Record<string, string> = {
  '/': 'Outfit Zone is an Egyptian store for shoes, sneakers and men’s clothing, with sizes from 38, cash on delivery and a look at the product before you pay.',
  '/products': 'Browse Outfit Zone men’s clothing and streetwear collection in Egypt, including available T-shirts, polos and shirts.',
  '/about': 'Learn about Outfit Zone and our approach to modern men’s streetwear.',
  '/contact': 'Contact Outfit Zone about products, sizing and orders.',
};

export type PolicyKey = 'returns' | 'shipping' | 'exchange';

export interface PolicyCopy {
  title: string;
  /** Meta description, written from this page's own sections. */
  description: string;
  intro: string;
  sections: { heading: string; body: string }[];
}

export const POLICY_PAGES: Record<PolicyKey, PolicyCopy> = {
  returns: {
    title: 'سياسة الاسترجاع',
    description: 'سياسة استرجاع Outfit Zone: استرجاع خلال 3 أيام من الاستلام، الحالات المقبولة، وطريقة استرداد المبلغ.',
    intro: 'بنتعامل مع كل طلب بجدية، ولو حصلت مشكلة في القطعة اللي وصلتك بنحلها معاك.',
    sections: [
      {
        heading: 'مدة الاسترجاع',
        body: 'تقدر تطلب استرجاع خلال 3 أيام من يوم الاستلام، بشرط إن القطعة بحالتها الأصلية ومستخدمتش، ومعاها العلبة أو التغليف اللي وصلت بيه.',
      },
      {
        heading: 'حالات بنقبلها',
        body: 'لو القطعة وصلت بمقاس مختلف عن اللي طلبته، أو لون مختلف، أو فيها عيب صناعة، أو تلف أثناء الشحن. في الحالات دي بنتحمل مصاريف الشحن كاملة.',
      },
      {
        heading: 'حالات مش بنقبلها',
        body: 'القطع المستخدمة أو المتسخة أو اللي اتشالت منها البطاقات، والقطع المخصصة أو المقاسات اللي اتعملت بطلب خاص. كمان مش بنقبل استرجاع العطور والاكسسوارات الشخصية بعد فتحها.',
      },
      {
        heading: 'طريقة الطلب',
        body: 'كلمنا على واتساب أو من صفحة «تواصل معنا» وابعت رقم الطلب وصورة للقطعة. بنرد عليك خلال يوم عمل واحد بتأكيد الاسترجاع وميعاد الاستلام.',
      },
      {
        heading: 'استرداد المبلغ',
        body: 'بعد ما القطعة توصلنا وتتفحص، بنرد المبلغ كاش أو تحويل على نفس الرقم اللي دفع منه الطلب، خلال 3 أيام عمل من قبول الاسترجاع.',
      },
    ],
  },
  shipping: {
    title: 'الشحن والتوصيل',
    description: 'الشحن والتوصيل من Outfit Zone: التوصيل لكل محافظات مصر خلال 2 إلى 5 أيام عمل، مصاريف الشحن، والدفع عند الاستلام.',
    intro: 'بنشحن لكل محافظات مصر، والدفع عند الاستلام في كل الطلبات.',
    sections: [
      {
        heading: 'مدة التوصيل',
        body: 'الطلب بيوصل خلال 2 إلى 5 أيام عمل من تأكيده على واتساب، حسب المحافظة. القاهرة والجيزة عادة أسرع، والمحافظات البعيدة بتاخد المدة الأطول.',
      },
      {
        heading: 'مصاريف الشحن',
        body: 'مصاريف الشحن بتتحسب حسب المحافظة وبتظهر بالظبط في صفحة إتمام الطلب قبل ما تأكد، ومفيش أي رسوم مخفية بعد كده.',
      },
      {
        heading: 'الدفع عند الاستلام',
        body: 'بتدفع كاش للمندوب لما الطلب يوصلك. تقدر تفتح الشحنة وتشوف المقاس والخامة قبل ما تدفع.',
      },
      {
        heading: 'لو مش موجود وقت التسليم',
        body: 'المندوب بيتصل قبل التسليم. لو مش رديت، بيتم إعادة المحاولة تاني يوم، ولو الطلب رجع لنا بنكلمك نحدد ميعاد تاني.',
      },
    ],
  },
  exchange: {
    title: 'استبدال المقاس',
    description: 'استبدال المقاس في Outfit Zone خلال 14 يوم من الاستلام، مع شروط الاستبدال ومصاريفه.',
    intro: 'لو المقاس طلع مش مظبوط، بنستبدله لك خلال 14 يوم من الاستلام.',
    sections: [
      {
        heading: 'المدة والشروط',
        body: 'الاستبدال متاح خلال 14 يوم من يوم الاستلام، بشرط إن القطعة متلبستش بره البيت ولسه بحالتها ومعاها تغليفها.',
      },
      {
        heading: 'توفر المقاس',
        body: 'الاستبدال مرتبط بتوفر المقاس المطلوب. لو المقاس مش موجود، بنقترح عليك مقاس بديل أو موديل تاني بنفس القيمة، أو بنرجع المبلغ لو مش عايز حاجة.',
      },
      {
        heading: 'مصاريف الاستبدال',
        body: 'لو الغلط من عندنا (مقاس أو لون مختلف عن اللي طلبته) بنتحمل مصاريف الشحن. لو العميل عايز يغيّر المقاس باختياره، مصاريف الشحن ذهاب وعودة على العميل وبتتحدد حسب المحافظة.',
      },
      {
        heading: 'طريقة الطلب',
        body: 'ابعت رقم الطلب والمقاس المطلوب على واتساب أو من صفحة «تواصل معنا»، وبنأكد لك الميعاد والمصاريف قبل ما نبعت المندوب.',
      },
    ],
  },
};

export const POLICY_KEYS: PolicyKey[] = ['returns', 'shipping', 'exchange'];

export function policyPath(key: PolicyKey): string {
  return '/policies/' + key;
}

export function getPolicyFromPath(pathname: string): { key: PolicyKey; path: string; copy: PolicyCopy } | null {
  const match = /^\/policies\/(returns|shipping|exchange)\/?$/.exec(pathname);
  if (!match) return null;
  const key = match[1] as PolicyKey;
  return { key, path: policyPath(key), copy: POLICY_PAGES[key] };
}
