import React from 'react';
import { useTheme } from '../context/ThemeContext';
import { useLanguage } from '../context/LanguageContext';

type PolicyKey = 'returns' | 'shipping' | 'exchange';

interface PolicyPageProps {
  policy: PolicyKey;
  onNavigate: (path: string) => void;
}

const CONTENT: Record<PolicyKey, { title: string; intro: string; sections: { heading: string; body: string }[] }> = {
  returns: {
    title: 'سياسة الاسترجاع',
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

const CONTENT_EN: Record<PolicyKey, { title: string; intro: string; sections: { heading: string; body: string }[] }> = {
  returns: {
    title: 'Returns Policy',
    intro: 'We take every order seriously. If there is an issue with the piece you received, we will work with you to resolve it.',
    sections: [
      {
        heading: 'Return Window',
        body: 'You can request a return within 3 days of delivery, as long as the item is unused, in its original condition, and includes its original packaging.',
      },
      {
        heading: 'Accepted Cases',
        body: 'We accept returns if you received the wrong size, the wrong color, a manufacturing defect, or shipping damage. In these cases, we cover the full shipping cost.',
      },
      {
        heading: 'Non-Returnable Cases',
        body: 'Used, dirty, or tag-removed items, as well as custom-made items or special orders. Opened perfumes and personal accessories cannot be returned.',
      },
      {
        heading: 'How to Request a Return',
        body: 'Message us on WhatsApp or via the Contact Us page with your order number and a photo of the item. We respond within one business day to confirm and schedule pickup.',
      },
      {
        heading: 'Refunds',
        body: 'Once the item is received and inspected, refunds are issued in cash or via transfer to the original payment number within 3 business days of approval.',
      },
    ],
  },
  shipping: {
    title: 'Shipping & Delivery',
    intro: 'We deliver across all Egyptian governorates with cash on delivery on every order.',
    sections: [
      {
        heading: 'Delivery Timeframe',
        body: 'Orders typically arrive within 2 to 5 business days after confirmation on WhatsApp, depending on your governorate. Cairo and Giza are usually faster.',
      },
      {
        heading: 'Shipping Fees',
        body: 'Shipping fees are calculated by governorate and shown clearly at checkout before you confirm your order, with no hidden charges.',
      },
      {
        heading: 'Cash on Delivery',
        body: 'You pay in cash to the courier when your order arrives. You can open the package and inspect the fabric and size before paying.',
      },
      {
        heading: 'If You Are Unavailable',
        body: 'The courier calls before delivery. If unreachable, another attempt is made the next day. If the order is returned to us, we contact you to reschedule.',
      },
    ],
  },
  exchange: {
    title: 'Size Exchange',
    intro: 'If the size does not fit quite right, we can exchange it within 14 days of delivery.',
    sections: [
      {
        heading: 'Window & Conditions',
        body: 'Exchanges are available within 14 days of delivery, provided the item has not been worn outdoors and remains in original condition with its packaging.',
      },
      {
        heading: 'Size Availability',
        body: 'Exchanges depend on stock availability. If your preferred size is unavailable, we can suggest an alternative size or model of the same value, or issue a refund.',
      },
      {
        heading: 'Exchange Shipping Costs',
        body: 'If the mistake is on our side (wrong size or color), we cover shipping. For customer-requested size changes, round-trip shipping fees apply based on your governorate.',
      },
      {
        heading: 'How to Request an Exchange',
        body: 'Send your order number and requested size via WhatsApp or the Contact Us page. We confirm timing and fees before dispatching the courier.',
      },
    ],
  },
};

export const PolicyPage: React.FC<PolicyPageProps> = ({ policy, onNavigate }) => {
  const { isDark } = useTheme();
  const { language } = useLanguage();
  const isAr = language === 'ar';
  const data = isAr ? CONTENT[policy] : CONTENT_EN[policy];

  const otherPolicies: { key: PolicyKey; label: string }[] = [
    { key: 'returns', label: isAr ? 'سياسة الاسترجاع' : 'Returns Policy' },
    { key: 'shipping', label: isAr ? 'الشحن والتوصيل' : 'Shipping & Delivery' },
    { key: 'exchange', label: isAr ? 'استبدال المقاس' : 'Size Exchange' },
  ].filter((item) => item.key !== policy) as { key: PolicyKey; label: string }[];

  return (
    <div className="max-w-4xl mx-auto px-2.5 sm:px-6 py-3 sm:py-10 text-start">
      <div className="oz-page-hero px-5 py-6 sm:px-10 sm:py-12 mb-5 sm:mb-8">
        <button
          type="button"
          onClick={() => onNavigate('/')}
          className="text-xs mb-3 inline-flex items-center gap-1.5 text-[#f5f2eb]/70 hover:text-white cursor-pointer"
        >
          {isAr ? '→ الرئيسية' : '← Home'}
        </button>

        <h1 className="oz-display-tight text-[1.95rem] sm:text-[3.2rem] text-[#f5f2eb] mb-2">
          {data.title}
        </h1>

        <p className="text-xs sm:text-sm text-[#f5f2eb]/75 max-w-xl">
          {data.intro}
        </p>
      </div>

      <div className="space-y-4">
        {data.sections.map((section) => (
          <section
            key={section.heading}
            className="oz-surface-stone p-6"
          >
            <h2 className="text-sm sm:text-base font-bold mb-2">
              {section.heading}
            </h2>
            <p className={`text-xs sm:text-sm leading-relaxed ${isDark ? 'text-neutral-300' : 'text-[#5a5752]'}`}>
              {section.body}
            </p>
          </section>
        ))}
      </div>

      <div className="mt-8 pt-6 border-t border-black/10 dark:border-white/10 flex flex-wrap gap-3">
        {otherPolicies.map((item) => (
          <button
            key={item.key}
            onClick={() => onNavigate(`/policies/${item.key}`)}
            className="text-xs font-semibold px-4 h-[40px] rounded-full border border-black/12 dark:border-white/15 bg-[#ecebe8] dark:bg-[#15151a] hover:border-black/30 dark:hover:border-white/30 transition-colors cursor-pointer"
          >
            {item.label}
          </button>
        ))}

        <button
          type="button"
          onClick={() => onNavigate('/contact')}
          className="oz-pill-cta oz-pill-cta--dark"
        >
          <span>{isAr ? 'تواصل معنا' : 'Contact us'}</span>
          <span className="oz-pill-cta__circle text-xs">{isAr ? '←' : '→'}</span>
        </button>
      </div>
    </div>
  );
};
