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
import {
  ViewAccordion,
  ViewAccordionContent,
  ViewAccordionToolbar,
  WorkbenchViewComponentProps,
  WorkbenchViewHandle,
} from '@eclipse-sirius/sirius-components-core';
import AttachFileIcon from '@mui/icons-material/AttachFile';
import DoneIcon from '@mui/icons-material/Done';
import DoneAllIcon from '@mui/icons-material/DoneAll';
import MoreVertIcon from '@mui/icons-material/MoreVert';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import Paper from '@mui/material/Paper';
import Button from '@mui/material/Button';
import Link from '@mui/material/Link';
import IconButton from '@mui/material/IconButton';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import Select from '@mui/material/Select';
import { Theme } from '@mui/material/styles';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { makeStyles } from 'tss-react/mui';
import { useShowStep } from '../walkthrough/useShowStep';
import { useWalkthrough } from '../walkthrough/useWalkthrough';
import { WalkthroughStepText } from '../walkthrough/WalkthroughStepText';
import { ChatMode } from './ChatView.types';
import { argumentHint, matchingCommands, typedCommand } from './slashCommands';
import { getBridgeUrl, useChatBridge } from './useChatBridge';

const useChatViewStyles = makeStyles()((theme: Theme) => ({
  view: {
    display: 'flex',
    flexDirection: 'column',
    height: '100%',
    minHeight: 0,
    padding: theme.spacing(1),
    gap: theme.spacing(1),
  },
  header: {
    display: 'flex',
    alignItems: 'center',
    gap: theme.spacing(1),
  },
  title: {
    fontWeight: theme.typography.fontWeightBold,
  },
  status: {
    flexGrow: 1,
    color: theme.palette.text.secondary,
  },
  files: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: theme.spacing(0.5, 1),
  },
  log: {
    flexGrow: 1,
    minHeight: 0,
    overflow: 'auto',
    display: 'flex',
    flexDirection: 'column',
    gap: theme.spacing(1),
  },
  pages: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: theme.spacing(0.75),
    '& .MuiButton-root': { textTransform: 'none', justifyContent: 'flex-start', maxWidth: '100%' },
  },
  receipt: {
    alignSelf: 'flex-end',
    marginTop: theme.spacing(-0.75),
    display: 'flex',
    color: theme.palette.text.secondary,
  },
  received: {
    color: theme.palette.primary.main,
  },
  user: {
    alignSelf: 'flex-end',
    maxWidth: '90%',
    padding: theme.spacing(0.75, 1),
    borderRadius: theme.spacing(1),
    backgroundColor: theme.palette.action.selected,
    whiteSpace: 'pre-wrap',
    overflowWrap: 'anywhere',
  },
  assistant: {
    overflowWrap: 'anywhere',
  },
  tool: {
    color: theme.palette.text.secondary,
    fontFamily: 'monospace',
    fontSize: '0.75rem',
    overflowWrap: 'anywhere',
  },
  error: {
    color: theme.palette.error.main,
    overflowWrap: 'anywhere',
  },
  walkthrough: {
    display: 'flex',
    alignItems: 'center',
    gap: theme.spacing(1),
    padding: theme.spacing(0.75, 1),
    border: `1px solid ${theme.palette.divider}`,
    borderRadius: theme.spacing(1),
  },
  walkthroughTitle: {
    flexGrow: 1,
    minWidth: 0,
  },
  offline: {
    color: theme.palette.warning.main,
  },
  composer: {
    display: 'flex',
    flexDirection: 'column',
    gap: theme.spacing(0.5),
    position: 'relative',
  },
  commands: {
    position: 'absolute',
    bottom: '100%',
    left: 0,
    right: 0,
    maxHeight: 260,
    overflowY: 'auto',
    zIndex: 2,
    marginBottom: theme.spacing(0.5),
  },
  command: {
    display: 'block',
    padding: theme.spacing(0.5, 1),
    cursor: 'pointer',
  },
  commandSelected: {
    backgroundColor: theme.palette.action.selected,
  },
  commandName: {
    fontFamily: 'monospace',
    fontWeight: 600,
  },
  commandArgs: {
    fontFamily: 'monospace',
    color: theme.palette.text.secondary,
    marginLeft: theme.spacing(1),
  },
  commandDescription: {
    display: 'block',
    color: theme.palette.text.secondary,
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
  },
  hint: {
    fontFamily: 'monospace',
    color: theme.palette.text.secondary,
    wordBreak: 'break-word',
  },
  hintCurrent: {
    color: theme.palette.text.primary,
    fontWeight: 700,
  },
  actions: {
    display: 'flex',
    alignItems: 'center',
    gap: theme.spacing(1),
  },
  mode: {
    marginRight: 'auto',
    fontSize: theme.typography.body2.fontSize,
  },
  commit: {
    color: theme.palette.text.secondary,
    fontSize: theme.typography.caption.fontSize,
  },
  permission: {
    display: 'flex',
    flexDirection: 'column',
    gap: theme.spacing(0.75),
    padding: theme.spacing(1),
    border: `1px solid ${theme.palette.warning.main}`,
    borderRadius: theme.spacing(1),
  },
  preview: {
    margin: 0,
    padding: theme.spacing(0.75),
    maxHeight: 160,
    overflow: 'auto',
    whiteSpace: 'pre-wrap',
    wordBreak: 'break-word',
    fontFamily: 'monospace',
    fontSize: theme.typography.caption.fontSize,
    backgroundColor: theme.palette.action.hover,
    borderRadius: theme.spacing(0.5),
  },
  permissionActions: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: theme.spacing(1),
  },
}));

const MODE_LABELS: Record<ChatMode, string> = {
  plan: 'Plan (read only)',
  ask: 'Ask before edits',
  auto: 'Edits and commands automatically',
};

/**
 * A chat with the Claude Code CLI of this computer, through the local bridge, about the project open in SysON.
 */
export const ChatView = forwardRef<WorkbenchViewHandle, WorkbenchViewComponentProps>(
  ({ id, editingContextId }: WorkbenchViewComponentProps, ref: React.ForwardedRef<WorkbenchViewHandle>) => {
    const { classes, cx } = useChatViewStyles();
    const [input, setInput] = useState<string>('');
    const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
    const logRef = useRef<HTMLDivElement | null>(null);

    useImperativeHandle(ref, () => ({ id, getWorkbenchViewConfiguration: () => ({}), applySelection: null }), [id]);

    const { state, connection, send, stop, reset, answerPermission, setMode, upload, fileUrl, bundleUrl, commands } =
      useChatBridge(editingContextId);
    // Typing "/" lists the commands; once one is typed, the line above the box shows its arguments.
    const [selected, setSelected] = useState<number>(0);
    const [menuClosedFor, setMenuClosedFor] = useState<string | null>(null);
    const offered = menuClosedFor === input ? [] : matchingCommands(input, commands);
    const chosen = typedCommand(input, commands);
    const hint = chosen ? argumentHint(input, chosen) : null;
    const pick = (name: string) => {
      setInput(`/${name} `);
      setSelected(0);
    };
    const fileInputRef = useRef<HTMLInputElement | null>(null);

    // An attached file is saved in the model folder; the message names it so Claude reads it.
    const attach = async (files: FileList | null) => {
      for (const file of Array.from(files ?? [])) {
        const path = await upload(file);
        setInput(
          (current) => `${current}${current ? '\n' : ''}${path ? `Attached: ${path}` : `Could not attach ${file.name}`}`
        );
      }
    };
    const { refetch } = useWalkthrough(editingContextId);
    const { showStep } = useShowStep();

    // The walkthrough the agent uploaded is the project's walkthrough: read it again and show its first step.
    const showWalkthrough = () => {
      refetch().then((result) => {
        const first = result.fetched ? result.walkthrough?.steps[0] : null;
        if (first) {
          showStep(first);
        }
      });
    };

    useEffect(() => {
      const log = logRef.current;
      if (log) {
        log.scrollTop = log.scrollHeight;
      }
    }, [state.entries.length, state.draft]);

    const submit = async () => {
      const text = input.trim();
      if (text && !state.busy && (await send(text))) {
        setInput('');
      }
    };

    const onKeyDown = (event: React.KeyboardEvent) => {
      if (offered.length > 0) {
        const at = Math.min(selected, offered.length - 1);
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          setSelected((at + (event.key === 'ArrowDown' ? 1 : offered.length - 1)) % offered.length);
          return;
        }
        if (event.key === 'Tab' || (event.key === 'Enter' && !event.shiftKey)) {
          event.preventDefault();
          pick(offered[at]?.name ?? '');
          return;
        }
        if (event.key === 'Escape') {
          event.preventDefault();
          setMenuClosedFor(input);
          return;
        }
      }
      if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();
        submit();
      }
    };

    let status = 'Connecting…';
    if (connection === 'connected') {
      status = state.busy ? 'Working…' : 'Claude Code on this computer';
    } else if (connection === 'offline') {
      status = 'Bridge not running';
    }

    return (
      <ViewAccordion id={id} title="SysML Co-pilot">
        <ViewAccordionToolbar>
          <Typography variant="caption" noWrap className={classes.status}>
            {status}
          </Typography>
          <IconButton size="small" aria-label="Chat actions" onClick={(event) => setMenuAnchor(event.currentTarget)}>
            <MoreVertIcon fontSize="small" />
          </IconButton>
          <Menu anchorEl={menuAnchor} open={!!menuAnchor} onClose={() => setMenuAnchor(null)}>
            <MenuItem
              disabled={connection !== 'connected'}
              onClick={() => {
                setMenuAnchor(null);
                reset();
              }}>
              New conversation
            </MenuItem>
            {state.links.bundle ? (
              <MenuItem component="a" href={bundleUrl} onClick={() => setMenuAnchor(null)}>
                Download task bundle (.zip)
              </MenuItem>
            ) : null}
            {state.links.taskReview ? (
              <MenuItem
                component="a"
                href={fileUrl(state.links.taskReview)}
                target="_blank"
                rel="noopener"
                onClick={() => setMenuAnchor(null)}>
                Open task review (prompt, files, rubric)
              </MenuItem>
            ) : null}
          </Menu>
        </ViewAccordionToolbar>
        <ViewAccordionContent>
          <div className={classes.view} data-testid="chat-view">
            <div className={classes.log} ref={logRef}>
              {connection === 'offline' ? (
                <Typography variant="body2" className={classes.offline}>
                  {`No chat bridge answers at ${getBridgeUrl()}. Start it on this computer with chat-kit/start-syson-chat.bat (see chat-kit/README.md).`}
                </Typography>
              ) : null}
              {state.entries.map((entry, index) => {
                if (entry.kind === 'user') {
                  return (
                    <React.Fragment key={index}>
                      <Typography variant="body2" className={classes.user}>
                        {entry.text}
                      </Typography>
                      {entry.id ? (
                        <span
                          className={cx(classes.receipt, entry.received && classes.received)}
                          title={entry.received ? 'Received by Claude' : 'Sent'}
                          aria-label={entry.received ? 'Received by Claude' : 'Sent'}>
                          {entry.received ? <DoneAllIcon sx={{ fontSize: 14 }} /> : <DoneIcon sx={{ fontSize: 14 }} />}
                        </span>
                      ) : null}
                    </React.Fragment>
                  );
                } else if (entry.kind === 'assistant') {
                  return (
                    <div key={index} className={classes.assistant}>
                      <WalkthroughStepText text={entry.text} />
                    </div>
                  );
                } else if (entry.kind === 'walkthrough') {
                  return (
                    <div key={index} className={classes.walkthrough}>
                      <Typography variant="body2" className={classes.walkthroughTitle}>
                        {`${entry.text} (${entry.steps ?? 0} steps, also in the Walkthrough panel)`}
                      </Typography>
                      <Button size="small" variant="outlined" onClick={showWalkthrough}>
                        Show in SysON
                      </Button>
                    </div>
                  );
                } else if (entry.kind === 'permission' && entry.permission) {
                  const { id, detail, preview, canAllowEdits, state: answer } = entry.permission;
                  return (
                    <div key={index} className={classes.permission}>
                      <Typography variant="body2">
                        {answer === 'pending'
                          ? `Claude wants to use ${entry.text}: ${detail}`
                          : `${entry.text} ${detail}: ${answer === 'allowed' ? 'allowed' : 'denied'}`}
                      </Typography>
                      {answer === 'pending' && preview ? <pre className={classes.preview}>{preview}</pre> : null}
                      {answer === 'pending' ? (
                        <div className={classes.permissionActions}>
                          <Button size="small" variant="contained" onClick={() => answerPermission(id, 'allow')}>
                            Allow
                          </Button>
                          {canAllowEdits ? (
                            <Button size="small" variant="outlined" onClick={() => answerPermission(id, 'allow-edits')}>
                              Allow all edits
                            </Button>
                          ) : null}
                          <Button size="small" color="inherit" onClick={() => answerPermission(id, 'deny')}>
                            Deny
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  );
                } else if (entry.kind === 'plan' && entry.permission) {
                  const { id, state: answer } = entry.permission;
                  return (
                    <div key={index} className={classes.permission}>
                      <Typography variant="body2" className={classes.title}>
                        {answer === 'pending'
                          ? 'Plan ready'
                          : answer === 'allowed'
                          ? 'Plan approved'
                          : 'Plan not approved'}
                      </Typography>
                      <div className={classes.assistant}>
                        <WalkthroughStepText text={entry.text} />
                      </div>
                      {answer === 'pending' ? (
                        <div className={classes.permissionActions}>
                          <Button size="small" variant="contained" onClick={() => answerPermission(id, 'approve-ask')}>
                            Approve, ask before edits
                          </Button>
                          <Button size="small" variant="outlined" onClick={() => answerPermission(id, 'approve-auto')}>
                            Approve, edit automatically
                          </Button>
                          <Button size="small" color="inherit" onClick={() => answerPermission(id, 'deny')}>
                            Keep planning
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  );
                } else if (entry.kind === 'pages') {
                  return (
                    <div key={index} className={classes.pages}>
                      {(entry.files ?? []).map((file) => (
                        <Button
                          key={file}
                          size="small"
                          variant="outlined"
                          startIcon={<OpenInNewIcon />}
                          href={fileUrl(file)}
                          target="_blank"
                          rel="noopener noreferrer"
                          title={file}>
                          {file.split('/').pop()}
                        </Button>
                      ))}
                    </div>
                  );
                } else if (entry.kind === 'commit') {
                  return (
                    <div key={index} className={classes.commit}>
                      <div>{entry.text}</div>
                      <div className={classes.files}>
                        {(entry.files ?? []).map((file) => (
                          <Link
                            key={file}
                            href={fileUrl(file)}
                            target="_blank"
                            rel="noopener noreferrer"
                            underline="hover">
                            {file}
                          </Link>
                        ))}
                      </div>
                    </div>
                  );
                } else if (entry.kind === 'tool') {
                  return (
                    <div key={index} className={classes.tool}>
                      {entry.text}
                    </div>
                  );
                }
                return (
                  <Typography key={index} variant="body2" className={classes.error}>
                    {entry.text}
                  </Typography>
                );
              })}
              {state.draft ? (
                <div className={classes.assistant}>
                  <WalkthroughStepText text={state.draft} />
                </div>
              ) : null}
            </div>
            <div className={classes.composer}>
              {offered.length > 0 ? (
                <Paper elevation={4} className={classes.commands} role="listbox" aria-label="Commands">
                  {offered.map((command, index) => (
                    <div
                      key={command.name}
                      role="option"
                      aria-selected={index === Math.min(selected, offered.length - 1)}
                      className={cx(
                        classes.command,
                        index === Math.min(selected, offered.length - 1) && classes.commandSelected
                      )}
                      onMouseEnter={() => setSelected(index)}
                      onMouseDown={(event) => {
                        event.preventDefault();
                        pick(command.name);
                      }}>
                      <Typography variant="body2" component="span" className={classes.commandName}>
                        /{command.name}
                      </Typography>
                      <Typography variant="caption" component="span" className={classes.commandArgs}>
                        {command.args}
                      </Typography>
                      <Typography variant="caption" className={classes.commandDescription} title={command.description}>
                        {command.description}
                      </Typography>
                    </div>
                  ))}
                </Paper>
              ) : null}
              {chosen && hint && offered.length === 0 ? (
                <Typography variant="caption" className={classes.hint} aria-label="Command arguments">
                  /{chosen.name}
                  {hint.parts.map((part, index) => (
                    <span key={part} className={index === hint.current ? classes.hintCurrent : undefined}>
                      {' '}
                      {part}
                    </span>
                  ))}
                  {hint.current === -1 ? ' (Enter to send)' : ''}
                </Typography>
              ) : null}
              <TextField
                multiline
                minRows={2}
                maxRows={8}
                size="small"
                placeholder="Ask about this model"
                value={input}
                disabled={connection !== 'connected'}
                onChange={(event) => {
                  setInput(event.target.value);
                  setSelected(0);
                }}
                onKeyDown={onKeyDown}
                inputProps={{ 'aria-label': 'Message' }}
              />
              <div className={classes.actions}>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  hidden
                  onChange={(event) => {
                    attach(event.target.files);
                    event.target.value = '';
                  }}
                />
                <IconButton
                  size="small"
                  aria-label="Attach files"
                  disabled={connection !== 'connected'}
                  onClick={() => fileInputRef.current?.click()}>
                  <AttachFileIcon fontSize="small" />
                </IconButton>
                <Select
                  variant="standard"
                  size="small"
                  className={classes.mode}
                  value={state.mode}
                  disabled={connection !== 'connected' || state.busy}
                  onChange={(event) => setMode(event.target.value as ChatMode)}
                  inputProps={{ 'aria-label': 'Permission mode' }}>
                  {(Object.keys(MODE_LABELS) as ChatMode[]).map((mode) => (
                    <MenuItem key={mode} value={mode}>
                      {MODE_LABELS[mode]}
                    </MenuItem>
                  ))}
                </Select>
                {state.busy ? (
                  <Button variant="outlined" size="small" onClick={stop}>
                    Stop
                  </Button>
                ) : null}
                <Button
                  variant="contained"
                  size="small"
                  disabled={connection !== 'connected' || state.busy || !input.trim()}
                  onClick={submit}>
                  Send
                </Button>
              </div>
            </div>
          </div>
        </ViewAccordionContent>
      </ViewAccordion>
    );
  }
);
