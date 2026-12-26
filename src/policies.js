// Open-source built-in routing policy template for F50-multilink.
// Zero private subscription URLs, provider domains, or credentials.
// Local private overrides can be kept in src/policies.local.js (gitignored) and merged via `python build.py --local-policies`.
const Policies = {
  _default: {
    key: 'FL_DEFAULT',
    groups: [
      { name: '节点选择', type: 'select', opts: ['自动选择'], pool: 'all', first: '自动选择' },
      { name: '自动选择', type: 'url-test', opts: [], pool: 'all', first: 'node' },
      { name: '海外 AI', type: 'select', opts: ['节点选择', 'DIRECT'], pool: 'all', first: '节点选择' },
      { name: '国际流媒体', type: 'select', opts: ['节点选择', 'DIRECT'], pool: 'all', first: '节点选择' },
      { name: '港台番剧', type: 'select', opts: ['DIRECT', '节点选择'], pool: 'hk-tw', first: 'DIRECT' },
      { name: '游戏与开发', type: 'select', opts: ['节点选择', 'DIRECT'], pool: 'all', first: '节点选择' },
      { name: '国内直连', type: 'select', opts: ['DIRECT', '节点选择'], pool: 'all', first: 'DIRECT' }
    ],
    rules: [
      {
        target: '海外 AI',
        field: 'domain_list',
        items: [
          'domain:openai.com',
          'domain:chatgpt.com',
          'domain:oaistatic.com',
          'domain:oaiusercontent.com',
          'domain:anthropic.com',
          'domain:claude.ai',
          'domain:claude.com',
          'domain:gemini.google.com',
          'domain:aistudio.google.com',
          'domain:generativelanguage.googleapis.com',
          'domain:deepmind.com',
          'domain:perplexity.ai',
          'domain:grok.com',
          'domain:x.ai',
          'domain:copilot.microsoft.com',
          'domain:cursor.sh',
          'domain:cursor.com'
        ]
      },
      {
        target: '港台番剧',
        field: 'domain_list',
        items: [
          'domain:bahamut.com.tw',
          'domain:gamer.com.tw',
          'domain:biliintl.com',
          'domain:viu.com',
          'domain:viu.tv'
        ]
      },
      {
        target: '国际流媒体',
        field: 'domain_list',
        items: [
          'domain:youtube.com',
          'domain:youtu.be',
          'domain:googlevideo.com',
          'domain:ytimg.com',
          'domain:netflix.com',
          'domain:nflxvideo.net',
          'domain:nflximg.net',
          'domain:disneyplus.com',
          'domain:spotify.com',
          'domain:twitch.tv'
        ]
      },
      {
        target: '游戏与开发',
        field: 'domain_list',
        items: [
          'domain:github.com',
          'domain:githubusercontent.com',
          'domain:githubassets.com',
          'domain:steamcommunity.com',
          'domain:store.steampowered.com',
          'domain:steampowered.com',
          'domain:discord.com',
          'domain:discord.gg',
          'domain:discordapp.com',
          'domain:playstation.net',
          'domain:xboxlive.com'
        ]
      },
      {
        target: '国内直连',
        field: 'domain_list',
        items: [
          'geosite:cn',
          'geosite:private'
        ]
      },
      {
        target: '国内直连',
        field: 'ip_list',
        items: [
          'geoip:cn',
          'geoip:private'
        ]
      }
    ],
    fallback: '节点选择',
    skip: {}
  }
};
