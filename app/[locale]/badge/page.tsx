import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { localizedMetadata } from "@/lib/seo";
import { ArticleDocView, type ArticleDoc } from "@/components/article-doc";
import { ArticleJsonLd, BreadcrumbJsonLd, FaqJsonLd } from "@/components/json-ld";

const PATH = "/badge";

// Labels follow TMI/src/i18n.py (acct_tab, acct_publish, lb_badge_setup,
// lb_copy_badge). The live sample uses the same renderer as a personal badge.
const guides = {
  zh: {
    title: "把 TMI 徽章贴到 GitHub 个人主页",
    intro:
      "你选的榜单主角会出现在徽章上。名字下方是累计 token，右侧印章是你的全球排名。已同步的成长阶段会显示在名字上方。哈吉米没有 ∞ 阶段。",
    heading: "添加个人徽章",
    steps: [
      "在 TMI 的「设置 → 账号与榜单」登录，填写昵称，选择榜单主角。阅读公开说明，确认「加入排行榜」。",
      "在「设置 → 账号与榜单」中打开「徽章设置…」，点击「复制我的排行榜徽章」。",
      "在 GitHub 打开与你的用户名同名的公开仓库。还没有的话，新建这个仓库并勾选 Add a README。",
      "把复制的一行 Markdown 粘贴到 README.md 并保存。以后换主角、名次或用量变化，徽章都会自动更新。",
    ],
    example: "下面是格式示例。请使用 App 复制的那一行，里面已经填好了你的公开编号。",
    faqHeading: "常见问题",
    faq: [
      {
        q: "为什么只有 TMI 合照，没有我的数据？",
        a: "先确认你已加入排行榜，再等首次同步完成。隐藏排名后，徽章也会恢复成没有个人数据的合照。旧版记录如果有排名却没有主角，会显示合照和实际成绩。",
      },
      {
        q: "为什么刚换了主角，徽章还没变？",
        a: "网站会缓存徽章约 10 分钟，GitHub 的图片缓存也可能晚些刷新。只要还是同一个公开账号，就不用重新粘贴。",
      },
      {
        q: "别人能从徽章看到什么？",
        a: "徽章显示公开榜上的昵称、主角、累计 token 和排名，以及已同步的 ∞ 阶段。图片链接含公开编号。邮箱、余额、聊天内容和代码都不会出现在徽章上。",
      },
    ],
    cta: {
      heading: "选一位榜单主角",
      body: "在 TMI 里设置公开资料，复制自己的徽章。",
      primaryLabel: "下载 TMI",
      secondaryLabel: "查看排行榜",
    },
  },
  en: {
    title: "Your TMI badge on GitHub",
    intro:
      "Your chosen companion appears beside your name. The number below your name counts total tokens. The stamp shows your global rank. Synced ∞ stages appear above your name. Hajimi has no ∞ stage.",
    heading: "Add the badge to your profile",
    steps: [
      "In TMI, sign in under Settings → Account & rank. Enter a display name, pick your companion, review what will be public and confirm “Join the leaderboard”.",
      "Go to Settings → Account & rank → Badge setup… in TMI. Select “Copy my leaderboard badge”.",
      "Open the public GitHub repository named after your username. If you need to create it, select “Add a README”.",
      "Paste the line of Markdown into README.md and save. The image updates as your companion, rank or total changes.",
    ],
    example:
      "The example shows the format. Use the line you copied in TMI, which already includes your public ID.",
    faqHeading: "Questions",
    faq: [
      {
        q: "Why do I see the group portrait without my stats?",
        a: "Check that you joined the leaderboard and let the first sync finish. Hiding your rank also brings back the group portrait with no stats. Earlier public entries without a chosen companion keep their scores alongside the group portrait.",
      },
      {
        q: "Why is my previous companion still there?",
        a: "The site caches the badge for about ten minutes. GitHub may keep its own copy longer. Your existing Markdown keeps working for the same public account.",
      },
      {
        q: "What can visitors see?",
        a: "The image shows your public display name, companion, total tokens, rank and any synced ∞ stage. Its URL contains your public ID. Your email, balance, chats and code stay off the badge.",
      },
    ],
    cta: {
      heading: "Choose your companion",
      body: "Set up your public profile and copy your badge in TMI.",
      primaryLabel: "Download TMI",
      secondaryLabel: "View leaderboard",
    },
  },
  ja: {
    title: "GitHub に TMI バッジを飾ろう",
    intro:
      "名前の横にランキングで選んだキャラクターが登場します。名前の下の数字は累計トークン数、右のスタンプは世界順位です。同期済みの成長段階は名前の上に表示されます。Hajimi には ∞ の段階がありません。",
    heading: "プロフィールに追加する手順",
    steps: [
      "TMI の「設定 → アカウント・順位」でログインし、表示名とキャラクターを設定します。公開内容を確認して「ランキングに参加」を選びます。",
      "TMI の「設定 → アカウント・順位 → バッジ設定…」を開き、「自分のランキングバッジをコピー」を押します。",
      "GitHub でユーザー名と同じ名前の公開リポジトリを開きます。新しく作る場合は「Add a README」にチェックを入れます。",
      "コピーした Markdown の 1 行を README.md に貼り付けて保存します。キャラクターや順位、累計が変わるとバッジも自動で更新されます。",
    ],
    example:
      "下は書式の例です。TMI でコピーした行には、あなたの公開 ID が入っています。その行を使ってください。",
    faqHeading: "よくある質問",
    faq: [
      {
        q: "集合イラストだけで、成績が出ないのはなぜですか？",
        a: "ランキングに参加しているか確認し、初回の同期を待ってください。順位を非公開にした場合も集合イラストだけになります。キャラクター未選択の旧版の公開記録には集合イラストと成績が表示されます。",
      },
      {
        q: "キャラクターを変えたのに前のままです。",
        a: "サイトのキャッシュは約 10 分で更新されます。GitHub ではもう少し時間がかかる場合があります。同じ公開アカウントなら貼り直す必要はありません。",
      },
      {
        q: "何が公開されますか？",
        a: "ランキング上の表示名、キャラクター、累計トークン数、順位に加え、同期済みの ∞ の段階があれば表示されます。画像の URL には公開 ID が含まれます。メールアドレス、残高、会話やコードは表示されません。",
      },
    ],
    cta: {
      heading: "キャラクターを選ぼう",
      body: "TMI で公開プロフィールを設定してバッジをコピーできます。",
      primaryLabel: "TMI をダウンロード",
      secondaryLabel: "ランキングを見る",
    },
  },
  ko: {
    title: "GitHub에 내 TMI 배지 달기",
    intro:
      "이름 옆에는 리더보드에서 고른 캐릭터가 나타나요. 이름 아래 숫자는 누적 토큰 수, 오른쪽 도장은 세계 순위예요. 동기화한 성장 단계는 이름 위에 표시돼요. Hajimi에게는 ∞ 단계가 없어요.",
    heading: "프로필에 배지 추가하기",
    steps: [
      "TMI의 ‘설정 → 계정과 순위’에서 로그인하고 닉네임과 캐릭터를 정하세요. 공개할 항목을 확인하고 ‘리더보드 참여’를 선택하세요.",
      "TMI에서 ‘설정 → 계정과 순위 → 배지 설정…’을 열고 ‘내 리더보드 배지 복사’를 누르세요.",
      "GitHub에서 사용자 이름과 같은 이름의 공개 저장소를 여세요. 새로 만든다면 ‘Add a README’를 선택하세요.",
      "복사한 Markdown 한 줄을 README.md에 붙여 넣고 저장하세요. 캐릭터, 순위, 누적 사용량이 바뀌면 배지도 자동으로 바뀌어요.",
    ],
    example:
      "아래는 형식 예시예요. TMI에서 복사한 줄에는 내 공개 ID가 이미 들어 있으니 그 줄을 사용하세요.",
    faqHeading: "자주 묻는 질문",
    faq: [
      {
        q: "세 캐릭터만 보이고 내 기록은 왜 안 보이나요?",
        a: "리더보드에 참여했는지 확인한 뒤 첫 동기화가 끝날 때까지 기다려 주세요. 순위를 숨겼을 때도 캐릭터만 보여요. 캐릭터를 고르지 않은 이전 버전의 공개 기록에는 세 캐릭터와 함께 점수가 표시돼요.",
      },
      {
        q: "캐릭터를 바꿨는데 왜 그대로인가요?",
        a: "사이트에서 약 10분 동안 배지를 캐시에 보관해요. GitHub에서는 갱신이 더 늦을 수 있어요. 같은 공개 계정이라면 다시 붙여 넣을 필요가 없어요.",
      },
      {
        q: "어떤 정보가 공개되나요?",
        a: "공개된 닉네임, 캐릭터, 누적 토큰 수와 순위가 배지에 표시돼요. 동기화한 ∞ 단계가 있으면 함께 표시돼요. 이미지 주소에는 공개 ID가 포함돼요. 이메일, 잔액, 대화와 코드는 표시되지 않아요.",
      },
    ],
    cta: {
      heading: "캐릭터를 골라 보세요",
      body: "TMI에서 공개 프로필을 설정하고 내 배지를 복사하세요.",
      primaryLabel: "TMI 다운로드",
      secondaryLabel: "리더보드 보기",
    },
  },
};

const BREADCRUMB: Record<Locale, string> = {
  en: "README badge",
  zh: "README 徽章",
  ja: "README バッジ",
  ko: "README 배지",
};

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return localizedMetadata(PATH, locale as Locale);
}

export default async function BadgePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const tnav = await getTranslations("TopBar");

  const badge = await getTranslations("LeaderboardPage");
  const guide = guides[locale as Locale] ?? guides.en;
  const breadcrumbLabel = BREADCRUMB[locale as Locale] ?? BREADCRUMB.en;
  // Mirror app.py's _copy_badge and tmi_page. The TMI site has two locales.
  const site = `https://www.tokenforest.com.au/tmi/${locale === "zh" ? "zh" : "en"}`;
  const board = `${site}/leaderboard/`;
  const doc: ArticleDoc = {
    eyebrow: breadcrumbLabel,
    title: guide.title,
    intro: guide.intro,
    sections: [
      { img: { src: "/badge/demo.svg?v=tmi-1", width: 460, height: 140, alt: badge("badgeAlt") } },
      { h2: guide.heading },
      { steps: guide.steps },
      { p: guide.example },
      { code: `[![My TMI](https://www.tokenforest.com.au/badge/YOUR_ID.svg?v=tmi-1)](${board})` },
    ],
    faq: guide.faq,
    faqHeading: guide.faqHeading,
    cta: { ...guide.cta, primaryHref: `${site}/download/`, secondaryHref: board },
  };

  return (
    <>
      <BreadcrumbJsonLd
        locale={locale as Locale}
        items={[
          { name: tnav("home"), path: "/" },
          { name: breadcrumbLabel, path: PATH },
        ]}
      />
      <ArticleJsonLd
        locale={locale as Locale}
        headline={doc.title}
        description={doc.intro}
        path={PATH}
        datePublished="2026-07-16"
        dateModified="2026-12-19"
      />
      {doc.faq && <FaqJsonLd items={doc.faq.map((f) => ({ question: f.q, answer: f.a }))} />}
      <ArticleDocView doc={doc} />
    </>
  );
}
