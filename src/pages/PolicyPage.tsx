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
        body: 'مصاريف الشحن 80 جنيه لكل محافظات مصر، بتتضاف على إجمالي الطلب وبتظهر قبل ما تأكد، ومفيش أي رسوم مخفية بعد كده.',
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

export const PolicyPage: React.FC<PolicyPageProps> = ({ policy, onNavigate }) => {
  const { isDark } = useTheme();
  const { language } = useLanguage();
  const isAr = language === 'ar';
  const data = CONTENT[policy];

  const otherPolicies: { key: PolicyKey; label: string }[] = [
    { key: 'returns', label: 'سياسة الاسترجاع' },
    { key: 'shipping', label: 'الشحن والتوصيل' },
    { key: 'exchange', label: 'استبدال المقاس' },
  ].filter((item) => item.key !== policy) as { key: PolicyKey; label: string }[];

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10 sm:py-14 text-right">
      <button
        onClick={() => onNavigate('/')}
        className={`text-xs mb-6 inline-flex items-center gap-1.5 ${isDark ? 'text-neutral-400 hover:text-white' : 'text-neutral-600 hover:text-black'}`}
      >
        ← الرئيسية
      </button>

      <h1 className={`text-2xl sm:text-3xl font-extrabold mb-3 ${isDark ? 'text-white' : 'text-neutral-900'}`}>
        {isAr ? data.title : data.title}
      </h1>

      <p className={`text-sm mb-8 ${isDark ? 'text-neutral-400' : 'text-neutral-600'}`}>
        {data.intro}
      </p>

      <div className="space-y-6">
        {data.sections.map((section) => (
          <section
            key={section.heading}
            className={`rounded-2xl border p-5 ${isDark ? 'border-neutral-800 bg-[#101014]' : 'border-neutral-200 bg-white'}`}
          >
            <h2 className={`text-sm font-bold mb-2 ${isDark ? 'text-white' : 'text-neutral-900'}`}>
              {section.heading}
            </h2>
            <p className={`text-xs leading-relaxed ${isDark ? 'text-neutral-400' : 'text-neutral-600'}`}>
              {section.body}
            </p>
          </section>
        ))}
      </div>

      <div className={`mt-10 pt-6 border-t flex flex-wrap gap-3 ${isDark ? 'border-neutral-800' : 'border-neutral-200'}`}>
        {otherPolicies.map((item) => (
          <button
            key={item.key}
            onClick={() => onNavigate(`/policies/${item.key}`)}
            className={`text-xs px-3.5 py-2 rounded-full border ${isDark ? 'border-neutral-800 text-neutral-300 hover:bg-neutral-900' : 'border-neutral-300 text-neutral-700 hover:bg-neutral-100'}`}
          >
            {item.label}
          </button>
        ))}

        <button
          onClick={() => onNavigate('/contact')}
          className={`text-xs px-3.5 py-2 rounded-full border ${isDark ? 'border-neutral-800 text-neutral-300 hover:bg-neutral-900' : 'border-neutral-300 text-neutral-700 hover:bg-neutral-100'}`}
        >
          تواصل معنا
        </button>
      </div>
    </div>
  );
};
