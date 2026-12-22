import React from 'react';
import { engine, S } from './engine';
import { sfx } from './audio';
import {
  eventImg,
  uiImg,
  Block,
  Heading,
  ProgressBanner,
  SecretTag,
  ShareTag,
  PlayerTag,
} from './ui';
import { PickerButtons } from './screens';

function FactionEmblem({ faction, className = '', size = 480 }) {
  return (
    <img
      className={`evt-emblem ${className}`}
      style={{ width: size, height: size }}
      src={uiImg(faction === 'Blue' ? 'blueTeam' : 'redTeam')}
      alt=""
      draggable="false"
    />
  );
}

function PickInstructionCard({ children, className = '' }) {
  return <Block className={`evt-instructions ${className}`}>{children}</Block>;
}

function TipCard({ text }) {
  if (!text) return null;
  return <Block className="evt-tip">{text}</Block>;
}

function ChoiceButtons({ order, labels, selected, onSelect, big = false }) {
  return (
    <div className={`choice-buttons ${big ? 'choice-buttons--big' : ''}`}>
      {order.map((key) => {
        const sel = selected === key;
        return (
          <button
            key={key}
            type="button"
            className={`choice-btn ${sel ? 'is-selected' : ''}`}
            onClick={() => {
              sfx('tick', 0.35);
              onSelect(key);
            }}
          >
            <span className="choice-btn-shadow" />
            <span className="choice-btn-card">{labels[key]}</span>
          </button>
        );
      })}
    </div>
  );
}

export function EventScreen() {
  const ev = engine.currentEvent;
  const active = engine.activePlayer;
  const evUI = engine.state.eventUI || {};
  const id = ev.ID;

  switch (id) {
    case 'Swap':
      return (
        <div className="screen evt-screen">
          <PickInstructionCard>{engine.replacePlaceholders(ev.Instructions)}</PickInstructionCard>
          <PickerButtons />
          <ProgressBanner text={S.ProgressPick} />
        </div>
      );

    case 'Detector':
      return (
        <div className="screen evt-screen">
          <PickInstructionCard className="evt-instructions--picker">
            {engine.replacePlaceholders(ev.Instructions)}
          </PickInstructionCard>
          <PickerButtons />
          <SecretTag />
          <ProgressBanner text={S.ProgressPick} />
        </div>
      );

    case 'Undercover':
      return (
        <div className="screen evt-screen">
          <PickInstructionCard>{engine.replacePlaceholders(ev.Instructions)}</PickInstructionCard>
          <PickerButtons />
          <SecretTag />
          <ProgressBanner text={S.ProgressPick} />
        </div>
      );

    case 'InfoForTwo':
      return (
        <div className="screen evt-screen">
          <PickInstructionCard>{engine.replacePlaceholders(ev.Instructions)}</PickInstructionCard>
          <PickerButtons />
          <SecretTag />
          <ProgressBanner text={S.ProgressPick} />
        </div>
      );

    case 'Share': {
      const faction = active.checkFaction();
      return (
        <div className="screen evt-screen share-screen">
          <div className="share-name">{evUI.nameUpper || active.playerName.toUpperCase()}</div>
          <div className="share-works-label">works for:</div>
          <FactionEmblem faction={faction} className="share-emblem" size={520} />
          <Block className="evt-instructions share-instructions">
            {evUI.instructions || engine.replacePlaceholders(ev.Instructions)}
          </Block>
          <PickerButtons />
          <ShareTag />
          <ProgressBanner text={S.ProgressShare} />
        </div>
      );
    }

    case 'OneRandom':
    case 'HiddenOneRandom': {
      const t = engine.targetPlayer;
      return (
        <div className="screen evt-screen random-screen">
          <PickInstructionCard>{engine.replacePlaceholders(ev.Instructions)}</PickInstructionCard>
          <FactionEmblem faction={t ? t.checkFaction() : 'Blue'} size={560} className="random-emblem" />
          <TipCard text={engine.replacePlaceholders(S.TipOneRandom)} />
          <SecretTag />
          <ProgressBanner text={S.Progress} />
        </div>
      );
    }

    case 'Flip': {
      const instr = evUI.instructions || '';
      return (
        <div className="screen evt-screen flip-screen">
          <PickInstructionCard>{engine.replacePlaceholders(instr)}</PickInstructionCard>
          <FactionEmblem faction={active.playerFaction} size={540} className="flip-emblem" />
          <SecretTag />
          <ProgressBanner text={S.Progress} />
        </div>
      );
    }

    case 'Strain': {
      let tip = S['TipScapegoat-2'];
      return (
        <div className="screen evt-screen strain-screen">
          <PickInstructionCard className="evt-instructions--long">
            {engine.replacePlaceholders(ev.Instructions)}
          </PickInstructionCard>
          <div className="strain-mark">
            <img src={uiImg('redTeam')} alt="" draggable="false" />
          </div>
          <TipCard text={tip} />
          <SecretTag />
          <ProgressBanner text={S.Progress} />
        </div>
      );
    }

    case 'Grudge':
    case 'Infatuation': {
      const lowerKey = id === 'Grudge' ? 'TipGrudge' : 'TipInfatuation';
      return (
        <div className="screen evt-screen target-screen">
          <Heading>{ev.Name.replace(/\n/g, ' ')}</Heading>
          <PickInstructionCard className="evt-instructions--target">
            {engine.replacePlaceholders(ev.Instructions)}
          </PickInstructionCard>
          <Block className="target-card">
            <div className="target-label">{evUI.targetInstruction}</div>
            <div className="target-name">{evUI.targetText}</div>
          </Block>
          <TipCard text={engine.replacePlaceholders(S[lowerKey])} />
          <SecretTag name={active.playerName} />
          <ProgressBanner text={S.Progress} />
        </div>
      );
    }

    case 'OneOfTwo':
    case 'TwoFriends': {
      const isOne = id === 'OneOfTwo';
      const instr = evUI.instructions || ev.Instructions;
      return (
        <div className="screen evt-screen two-screen">
          <PickInstructionCard>{engine.replacePlaceholders(instr)}</PickInstructionCard>
          <div className="pair-label">{evUI.targetInstructions}</div>
          <Block className="pair-card">
            <div className="pair-names">{(evUI.targets || '').trim()}</div>
          </Block>
          <SecretTag />
          <ProgressBanner text={S.Progress} />
        </div>
      );
    }

    case 'Defect': {
      const ui = evUI;
      const labels = { defect: 'Defect', stay: 'Stay the same' };
      const order = ui.selected === 'stay' ? ['stay', 'defect'] : ['defect', 'stay'];
      return (
        <div className="screen evt-screen defect-screen">
          <PickInstructionCard>{engine.replacePlaceholders(ui.instructions || '')}</PickInstructionCard>
          <FactionEmblem
            faction={active.playerFaction}
            size={ui.buttonsHidden ? 500 : 380}
            className={ui.buttonsHidden ? 'defect-emblem defect-emblem--alone' : 'defect-emblem'}
          />
          {!ui.buttonsHidden && (
            <ChoiceButtons
              order={order}
              labels={labels}
              selected={ui.selected}
              onSelect={(k) => engine.selectDefectButton(k)}
              big
            />
          )}
          <SecretTag />
          <ProgressBanner text={S.ProgressPick} />
        </div>
      );
    }

    case 'ChooseVoteShield': {
      const ui = evUI;
      const labels = { vote: 'Vote', shield: 'Shield' };
      return (
        <div className="screen evt-screen shield-screen">
          <PickInstructionCard>{engine.replacePlaceholders(ev.Instructions)}</PickInstructionCard>
          <ChoiceButtons
            order={ui.order || ['vote', 'shield']}
            labels={labels}
            selected={ui.selected}
            onSelect={(k) => engine.selectVoteShieldButton(k)}
            big
          />
          <ShareTag />
          <ProgressBanner text={S.ProgressPick} />
        </div>
      );
    }

    default:
      return (
        <div className="screen evt-screen">
          <PickInstructionCard>{engine.replacePlaceholders(ev.Instructions || '')}</PickInstructionCard>
          <ProgressBanner text={S.Progress} />
        </div>
      );
  }
}

/* ------------------------------------------------------------------ */
/* Operation result screens                                            */
/* ------------------------------------------------------------------ */
export function DetectorResultScreen() {
  const ev = engine.currentEvent;
  const info = engine.state.detectorResult || { text: '', isRed: false };
  const active = engine.activePlayer;
  return (
    <div className="screen evt-screen result-screen">
      <Heading>{ev.Name.replace(/\n/g, ' ')}</Heading>
      <Block className="evt-instructions evt-instructions--target">{info.text}</Block>
      <FactionEmblem faction={info.isRed ? 'Red' : 'Blue'} size={560} className="result-emblem" />
      <SecretTag name={active?.playerName} />
      <ProgressBanner text={S.Progress} />
    </div>
  );
}

export function UndercoverResultScreen() {
  const ev = engine.currentEvent;
  const info = engine.state.undercoverResult || { text: '', hideSprite: false, isRed: false };
  const active = engine.activePlayer;
  return (
    <div className="screen evt-screen result-screen">
      <Heading>{ev.Name.replace(/\n/g, ' ')}</Heading>
      <Block className={`evt-instructions evt-instructions--target ${info.hideSprite ? 'evt-instructions--glitch' : ''}`}>
        {info.text}
      </Block>
      {!info.hideSprite && (
        <FactionEmblem
          faction={info.isRed ? 'Red' : 'Blue'}
          size={540}
          className="result-emblem result-emblem--undercover"
        />
      )}
      <SecretTag name={active?.playerName} />
      <ProgressBanner text={S.Progress} />
    </div>
  );
}

export function InfoForTwoResultsScreen() {
  const ev = engine.currentEvent;
  const info = engine.state.infoForTwo || {
    instructions: '',
    target: 'One of you',
    worksFor: 'works for:',
    isRed: true,
  };
  const active = engine.activePlayer;
  return (
    <div className="screen evt-screen two-result-screen">
      <Heading>{ev.Name.replace(/\n/g, ' ')}</Heading>
      <Block className="evt-instructions evt-instructions--target">{info.instructions}</Block>
      <div className="two-big-target">{info.target}</div>
      <div className="two-works-label">{info.worksFor}</div>
      <FactionEmblem
        faction={info.isRed ? 'Red' : 'Blue'}
        size={470}
        className="two-result-emblem"
      />
      <ShareTag name={active?.playerName} />
      <ProgressBanner text={S.ProgressShare} />
    </div>
  );
}

export function ShareResultScreen() {
  const ev = engine.currentEvent;
  const info = engine.state.shareResult || {
    aboveLogo: 'works for:',
    name: '',
    nameUpper: '',
    faction: 'Blue',
  };
  return (
    <div className="screen evt-screen share-result-screen">
      <Heading>{ev.Name.replace(/\n/g, ' ')}</Heading>
      <div className="share-result-name">{info.nameUpper}</div>
      <div className="share-works-label">{info.aboveLogo}</div>
      <FactionEmblem faction={info.faction} size={520} className="share-result-emblem" />
      <Block className="evt-instructions">
        {info.name} has confessed.
      </Block>
      <ShareTag />
      <ProgressBanner text={S.ProgressShare} />
    </div>
  );
}

export function VoteScreen() {
  const active = engine.activePlayer;
  const pk = engine.state.picker;
  const defector = !!(pk && pk.defector);
  return (
    <div className="screen evt-screen vote-screen">
      {!defector && (
        <Block className="evt-instructions evt-instructions--vote">{S.VoteScreenText}</Block>
      )}
      {defector ? (
        <>
          <Block className="evt-instructions evt-instructions--vote">{S.DefectorVoteText}</Block>
          <img className="defector-image" src={eventImg('Defect')} alt="" draggable="false" />
        </>
      ) : (
        <PickerButtons style={{ top: 458 }} />
      )}
      <SecretTag name={active.playerName} />
      <ProgressBanner text={S.ProgressPick} />
    </div>
  );
}

