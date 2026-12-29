import { buildPasswordResetEmail, buildTeamInviteEmail, buildVerificationEmail } from "@/lib/email/emailTemplates";

const URL_WITH_TOKEN = "https://prism.example.edu/verify?token=abc&next=home";
const EMAILS = [buildPasswordResetEmail, buildVerificationEmail, buildTeamInviteEmail];

describe("the emails Prism sends", () => {
  it.each(EMAILS)("%p gives the link in the button, below it and in the plain text", (build) => {
    const { html, text } = build(URL_WITH_TOKEN);

    expect(html.match(/href="https:\/\/prism\.example\.edu\/verify\?token=abc&amp;next=home"/g)).toHaveLength(2);
    expect(text).toContain(URL_WITH_TOKEN);
  });

  it.each(EMAILS)("%p loads pictures only from Prism, and says nothing important in them", (build) => {
    const { html } = build(URL_WITH_TOKEN);
    const pictures = html.match(/<img [^>]+>/g)!;

    expect(pictures).toHaveLength(2);
    for (const picture of pictures) {
      expect(picture).toContain('src="https://prism.example.edu/email/');
      expect(picture).toContain('alt=""');
    }
  });

  it("can't be broken out of by a link with quotes or tags", () => {
    const { html } = buildVerificationEmail('https://prism.example.edu/verify?token="><script>');
    expect(html).not.toContain("<script>");
  });

  it("tells the placement team how long the invite works", () => {
    expect(buildTeamInviteEmail(URL_WITH_TOKEN).text).toContain("works once, for 3 days");
  });
});
