// Each subscription has a separate node namespace, preference key and PassWall 2 shunt.
const Routing = (() => {
  // Deterministic 8-hex key per subscription so arbitrary user subscription names never collide in UCI.
  function subKey(label) {
    let h = 2166136261 >>> 0;
    const s = String(label || 'default');
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return 'FL' + h.toString(16).padStart(8, '0');
  }

  function resolvePolicy(sub) {
    if (!sub || typeof Policies === 'undefined') return null;
    const specific = Policies[sub.displayName] || Policies[sub.remark];
    if (specific) return specific;
    const base = Policies._default;
    if (!base) return null;
    return { ...base, key: subKey(sub.remark || sub.id) };
  }

  function scope(raw, requested) {
    const active = raw.nodeMap.get(raw.activeNodeId)?.group;
    const subs = raw.subscriptions;
    const sub = subs.find(s => s.id === requested) || subs.find(s => s.remark === active) || subs[0] || null;
    const duplicate = !!(sub && subs.filter(s => s.remark === sub.remark).length > 1);
    const nodes = raw.nodes.filter(n => !duplicate && (sub ? n.group === sub.remark : !subs.length));
    const nodeMap = new Map(nodes.map(n => [n.id, n]));
    const policy = resolvePolicy(sub);
    return {
      ...raw,
      sub,
      duplicate,
      nodes,
      nodeMap,
      policy,
      subscriptions: sub ? [sub] : [],
      activeNodeId: nodeMap.has(raw.activeNodeId) ? raw.activeNodeId : '',
      foreign: !!active && !nodeMap.has(raw.activeNodeId),
      installed: !!policy && raw.rawNode === policy.key && raw.rulenode?.shunt_group === policy.key
    };
  }

  function allowed(group, node) {
    return !!node && (group.pool === 'all' || (group.pool === 'hk-tw' && ['hk', 'tw'].includes(node.code)));
  }

  // Only explicit router node IDs from the selected subscription are accepted.
  function compile(pw, choices) {
    const { policy, nodeMap } = pw;
    if (!policy || !pw.nodes.length || pw.duplicate) throw Error('此订阅没有可用节点');
    const resolve = (target, depth = 0) => {
      if (target === 'DIRECT') return '_direct';
      if (target === 'REJECT') return '_blackhole';
      const g = policy.groups.find(g => g.name === target);
      if (!g || depth >= policy.groups.length) throw Error('分组引用无效');
      const val = choices[g.name];
      if (g.opts.includes(val)) return resolve(val, depth + 1);
      const node = nodeMap.get(val);
      if (!allowed(g, node) || node.group !== pw.sub.remark) {
        throw Error('请先为「' + g.name + '」选择当前订阅的有效节点');
      }
      if (node.engine && node.engine !== 'sing-box' && node.engine !== 'Xray') {
        throw Error('「' + g.name + '」所选节点类型不支持分流');
      }
      return node.id;
    };
    const primaryNode = nodeMap.get(resolve(policy.groups[0].name));
    const engine = primaryNode?.engine === 'Xray' ? 'Xray' : 'sing-box';
    const route = {
      type: engine,
      protocol: '_shunt',
      remarks: 'F50 Multilink ' + pw.sub.displayName,
      shunt_group: policy.key,
      default_node: resolve(policy.fallback)
    };
    const sections = policy.rules.map((r, i) => {
      const name = policy.key + 'R' + String(i).padStart(2, '0');
      route[name] = resolve(r.target);
      return {
        name,
        values: {
          group: policy.key,
          remarks: 'FL ' + pw.sub.displayName + ' ' + (i + 1) + ' ' + r.target,
          network: 'tcp,udp',
          [r.field]: r.items.join(r.field === 'port' ? ',' : '\n')
        }
      };
    });
    return { sections, route, name: policy.key, primary: resolve(policy.groups[0].name) };
  }

  return { scope, allowed, compile, subKey };
})();
