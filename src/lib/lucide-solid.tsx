/* Solid 2.0 stand-in for lucide-solid's Icon and context modules.

   lucide-solid ships each icon as a tiny module that passes its path data to
   a shared `Icon`. That Icon, and the context next to it, are written for
   Solid 1.x (splitProps, solid-js/web, Ctx.Provider), so they fail to load
   under 2.0. The `lucideSolid2` plugin in vite.config.ts points their
   imports here instead, and every icon then renders through this file.
   Exports mirror the originals: Icon as the default, plus LucideContext and
   LucideProvider. */
import { createContext, For, omit, useContext } from 'solid-js';
import type { ParentProps } from 'solid-js';
import { dynamic } from '@solidjs/web';
import type { JSX } from '@solidjs/web';

type IconNode = readonly (readonly [string, Readonly<Record<string, string | number>>])[];

interface IconData {
  readonly name?: string;
  readonly size?: number;
  readonly node: IconNode;
}

interface LucideDefaults {
  readonly size?: number | string;
  readonly color?: string;
  readonly strokeWidth?: number | string;
  readonly absoluteStrokeWidth?: boolean;
  readonly nonScalingStroke?: boolean;
  readonly class?: string;
}

type IconProps = LucideDefaults &
  Omit<JSX.SvgSVGAttributes<SVGSVGElement>, 'class' | 'color'> & {
    readonly width?: number | string;
    readonly height?: number | string;
    readonly icon?: IconData;
    readonly iconNode?: IconNode;
  };

const LucideContext = createContext<LucideDefaults>({
  size: 24,
  color: 'currentColor',
  strokeWidth: 2,
  absoluteStrokeWidth: false,
  nonScalingStroke: false,
  class: '',
});

function LucideProvider(props: ParentProps<LucideDefaults>) {
  const value = omit(props, 'children');
  return <LucideContext value={value}>{props.children}</LucideContext>;
}

/** True when the caller labelled the icon, so it should stay in the accessibility tree. */
function isLabelled(attrs: object): boolean {
  return Object.keys(attrs).some((k) => k.startsWith('aria-') || k === 'role' || k === 'title');
}

function Icon(props: IconProps) {
  const ctx = useContext(LucideContext);
  const rest = omit(
    props,
    'size',
    'color',
    'strokeWidth',
    'absoluteStrokeWidth',
    'nonScalingStroke',
    'class',
    'icon',
    'iconNode',
    'width',
    'height',
    'children',
  );
  const size = () => props.size ?? ctx.size ?? 24;
  const viewBox = () => props.icon?.size ?? 24;
  const strokeWidth = () => {
    const width = Number(props.strokeWidth ?? ctx.strokeWidth ?? 2);
    const absolute = props.absoluteStrokeWidth ?? ctx.absoluteStrokeWidth;
    return absolute ? (width * viewBox()) / Number(size()) : width;
  };
  const className = () =>
    ['lucide', props.icon?.name ? `lucide-${props.icon.name}` : '', ctx.class, props.class]
      .filter(Boolean)
      .join(' ');
  const nonScaling = () => props.nonScalingStroke ?? ctx.nonScalingStroke;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={props.width ?? size()}
      height={props.height ?? size()}
      viewBox={`0 0 ${viewBox()} ${viewBox()}`}
      fill="none"
      stroke={props.color ?? ctx.color ?? 'currentColor'}
      stroke-width={strokeWidth()}
      stroke-linecap="round"
      stroke-linejoin="round"
      class={className()}
      aria-hidden={isLabelled(rest) ? undefined : 'true'}
      {...rest}
    >
      <For each={props.icon?.node ?? props.iconNode ?? []}>
        {([tag, attrs]) => {
          // `key` is lucide's React list key, not an SVG attribute.
          const svgAttrs = omit(attrs, 'key');
          const Shape = dynamic(() => tag);
          return (
            <Shape
              vector-effect={nonScaling() ? 'non-scaling-stroke' : undefined}
              {...svgAttrs}
            />
          );
        }}
      </For>
      {props.children}
    </svg>
  );
}

export { LucideContext, LucideProvider };
export default Icon;
