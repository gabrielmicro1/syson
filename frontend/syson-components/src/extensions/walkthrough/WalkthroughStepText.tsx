/*******************************************************************************
 * Copyright (c) 2026 micro1.
 * This program and the accompanying materials
 * are made available under the terms of the Eclipse Public License v2.0
 * which accompanies this distribution, and is available at
 * https://www.eclipse.org/legal/epl-2.0/
 *
 * SPDX-License-Identifier: EPL-2.0
 *
 * Contributors:
 *     micro1 - initial API and implementation
 *******************************************************************************/
import { CodeNode } from '@lexical/code-core';
import { LinkNode } from '@lexical/link';
import { ListItemNode, ListNode } from '@lexical/list';
import { $convertFromMarkdownString, TRANSFORMERS } from '@lexical/markdown';
import { HeadingNode, QuoteNode } from '@lexical/rich-text';
import { Theme } from '@mui/material/styles';
import { createEditor, IS_BOLD, IS_CODE, IS_HIGHLIGHT, IS_ITALIC, IS_STRIKETHROUGH, IS_UNDERLINE } from 'lexical';
import React, { useMemo } from 'react';
import { makeStyles } from 'tss-react/mui';

/**
 * A node of the serialized Lexical editor state. Only the fields read here are listed.
 */
interface MarkdownNode {
  type: string;
  children?: MarkdownNode[];
  text?: string;
  format?: number | string;
  tag?: string;
  listType?: string;
  start?: number;
  url?: string;
}

const ALLOWED_LINK_PROTOCOLS = ['http:', 'https:', 'mailto:'];

const useWalkthroughStepTextStyles = makeStyles()((theme: Theme) => ({
  text: {
    overflowWrap: 'anywhere',
    '& p': {
      marginTop: 0,
      marginBottom: theme.spacing(1),
    },
    '& pre': {
      whiteSpace: 'pre-wrap',
      padding: theme.spacing(1),
      backgroundColor: theme.palette.action.hover,
    },
    '& blockquote': {
      marginLeft: 0,
      paddingLeft: theme.spacing(1),
      borderLeft: `3px solid ${theme.palette.divider}`,
    },
  },
}));

/**
 * Parses Markdown with the Lexical Markdown importer, without any editor in the page. Raw HTML is never parsed
 * by this importer: it stays plain text.
 */
const parseMarkdown = (text: string): MarkdownNode[] => {
  const editor = createEditor({
    namespace: 'WalkthroughStepText',
    nodes: [HeadingNode, QuoteNode, ListNode, ListItemNode, CodeNode, LinkNode],
    onError: () => {},
  });
  try {
    editor.update(() => $convertFromMarkdownString(text, TRANSFORMERS), { discrete: true });
    const root = editor.getEditorState().toJSON().root as unknown as MarkdownNode;
    return root.children ?? [];
  } catch (error) {
    return [{ type: 'paragraph', children: [{ type: 'text', text, format: 0 }] }];
  }
};

export const isAllowedLinkTarget = (url: string): boolean => {
  try {
    return ALLOWED_LINK_PROTOCOLS.includes(new URL(url).protocol);
  } catch (error) {
    return false;
  }
};

const renderText = (node: MarkdownNode, key: string): React.ReactNode => {
  const format = typeof node.format === 'number' ? node.format : 0;
  let content: React.ReactNode = node.text ?? '';
  if (format & IS_CODE) {
    content = <code>{content}</code>;
  }
  if (format & IS_HIGHLIGHT) {
    content = <mark>{content}</mark>;
  }
  if (format & IS_UNDERLINE) {
    content = <u>{content}</u>;
  }
  if (format & IS_STRIKETHROUGH) {
    content = <s>{content}</s>;
  }
  if (format & IS_ITALIC) {
    content = <em>{content}</em>;
  }
  if (format & IS_BOLD) {
    content = <strong>{content}</strong>;
  }
  return <React.Fragment key={key}>{content}</React.Fragment>;
};

const renderChildren = (nodes: MarkdownNode[] | undefined, key: string): React.ReactNode[] =>
  (nodes ?? []).map((child, index) => renderNode(child, `${key}-${index}`));

const renderNode = (node: MarkdownNode, key: string): React.ReactNode => {
  const children = renderChildren(node.children, key);
  switch (node.type) {
    case 'text':
    case 'code-highlight':
      return renderText(node, key);
    case 'tab':
      return <React.Fragment key={key}>{'\t'}</React.Fragment>;
    case 'linebreak':
      return <br key={key} />;
    case 'paragraph':
      return <p key={key}>{children}</p>;
    case 'heading': {
      const level = Number.parseInt((node.tag ?? 'h1').replace('h', ''), 10);
      const Heading = `h${Math.min(Math.max(Number.isNaN(level) ? 1 : level, 1), 6)}` as keyof JSX.IntrinsicElements;
      return <Heading key={key}>{children}</Heading>;
    }
    case 'quote':
      return <blockquote key={key}>{children}</blockquote>;
    case 'code':
      return (
        <pre key={key}>
          <code>{children}</code>
        </pre>
      );
    case 'list':
      return node.listType === 'number' ? (
        <ol key={key} start={node.start}>
          {children}
        </ol>
      ) : (
        <ul key={key}>{children}</ul>
      );
    case 'listitem':
      return <li key={key}>{children}</li>;
    case 'link':
    case 'autolink':
      if (node.url && isAllowedLinkTarget(node.url)) {
        return (
          <a key={key} href={node.url} target="_blank" rel="noopener noreferrer">
            {children}
          </a>
        );
      }
      return <React.Fragment key={key}>{children}</React.Fragment>;
    default:
      return <React.Fragment key={key}>{children}</React.Fragment>;
  }
};

/**
 * Renders the Markdown text of a walkthrough step, read-only. Raw HTML is shown as text and links are kept only
 * when they target http:, https: or mailto:.
 */
export const WalkthroughStepText = ({ text }: { text: string }): JSX.Element => {
  const { classes } = useWalkthroughStepTextStyles();
  const nodes = useMemo(() => parseMarkdown(text), [text]);
  return <div className={classes.text}>{renderChildren(nodes, 'markdown')}</div>;
};
