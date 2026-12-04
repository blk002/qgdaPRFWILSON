import React, { useMemo } from 'react';
import { hasRichQuestionFormatting, parseRichQuestionHtml } from '../lib/richQuestionHtml';

function renderNodes(nodes, keyPrefix, inheritStrongColor) {
  return nodes.map((node, idx) => {
    const key = `${keyPrefix}-${idx}`;
    if (node.type === 'text') {
      return <React.Fragment key={key}>{node.value}</React.Fragment>;
    }
    if (node.type === 'br') {
      return <br key={key} />;
    }
    const children = renderNodes(node.children || [], key, inheritStrongColor);
    switch (node.tag) {
      case 'strong':
        return (
          <strong
            key={key}
            className={inheritStrongColor ? 'font-bold' : 'font-bold text-slate-950 dark:text-white'}
          >
            {children}
          </strong>
        );
      case 'em':
        return (
          <em key={key} className="italic">
            {children}
          </em>
        );
      case 'u':
        return (
          <u
            key={key}
            className="underline decoration-2 decoration-sky-500 dark:decoration-sky-400 underline-offset-[3px]"
          >
            {children}
          </u>
        );
      case 'mark':
        return (
          <mark
            key={key}
            className="bg-amber-200/80 dark:bg-amber-400/25 text-inherit px-1 rounded-xs"
          >
            {children}
          </mark>
        );
      case 's':
        return (
          <s key={key} className="line-through opacity-80">
            {children}
          </s>
        );
      case 'sup':
        return (
          <sup key={key} className="text-[0.72em] align-super leading-none">
            {children}
          </sup>
        );
      case 'sub':
        return (
          <sub key={key} className="text-[0.72em] align-sub leading-none">
            {children}
          </sub>
        );
      default:
        return <React.Fragment key={key}>{children}</React.Fragment>;
    }
  });
}

export default function RichQuestionText({
  html = '',
  fallbackText = '',
  inheritStrongColor = false,
}) {
  const canRenderRich = hasRichQuestionFormatting(html);
  const nodes = useMemo(
    () => (canRenderRich ? parseRichQuestionHtml(html) : []),
    [canRenderRich, html]
  );

  if (!canRenderRich || nodes.length === 0) {
    return <>{fallbackText}</>;
  }

  return <>{renderNodes(nodes, 'rq', inheritStrongColor)}</>;
}
