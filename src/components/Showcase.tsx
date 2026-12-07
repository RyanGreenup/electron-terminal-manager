import { For, Show, createSignal } from 'solid-js';
import type { ParentProps } from 'solid-js';
import ChevronRightIcon from '@lucide/solid/icons/chevron-right';
import FileIcon from '@lucide/solid/icons/file';
import FolderIcon from '@lucide/solid/icons/folder';
import FolderOpenIcon from '@lucide/solid/icons/folder-open';
import AsyncVirtualTree from './AsyncVirtualTree';
import { createPretendTransport } from './terminal/pretend-transport';
import { SystemShell } from './terminal/system-shell';
import { TerminalShell } from './terminal/terminal-shell';
import {
  Accordion,
  AccordionHeader,
  AccordionItem,
  AccordionPanel,
  AccordionTrigger,
} from '@ui-sdk/solid/accordion';
import { Button } from '@ui-sdk/solid/button';
import {
  Calendar,
  CalendarDay,
  CalendarGrid,
  CalendarHeading,
  CalendarNext,
  CalendarPrevious,
  CalendarWeekday,
  CalendarWeekdays,
  CalendarWeeks,
} from '@ui-sdk/solid/calendar';
import { Checkbox, CheckboxIndicator } from '@ui-sdk/solid/checkbox';
import {
  ColorPicker,
  ColorPickerArea,
  ColorPickerAreaThumb,
  ColorPickerInput,
  ColorPickerSlider,
  ColorPickerSliderThumb,
} from '@ui-sdk/solid/color-picker';
import {
  Combobox,
  ComboboxContent,
  ComboboxInput,
  ComboboxItem,
  ComboboxLabel,
  ComboboxList,
} from '@ui-sdk/solid/combobox';
import {
  DatePicker,
  DatePickerContent,
  DatePickerHint,
  DatePickerInput,
  DatePickerTrigger,
} from '@ui-sdk/solid/date-picker';
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '@ui-sdk/solid/dialog';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@ui-sdk/solid/menu';
import {
  Popover,
  PopoverClose,
  PopoverContent,
  PopoverDescription,
  PopoverTitle,
  PopoverTrigger,
} from '@ui-sdk/solid/popover';
import {
  Progress,
  ProgressIndicator,
  ProgressLabel,
  ProgressTrack,
  ProgressValue,
} from '@ui-sdk/solid/progress';
import { Radio, RadioGroup, RadioIndicator } from '@ui-sdk/solid/radio';
import { Rating, RatingItem } from '@ui-sdk/solid/rating';
import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from '@ui-sdk/solid/segmented-control';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@ui-sdk/solid/select';
import {
  Slider,
  SliderControl,
  SliderIndicator,
  SliderThumb,
  SliderTrack,
  SliderValue,
} from '@ui-sdk/solid/slider';
import { Switch, SwitchThumb } from '@ui-sdk/solid/switch';
import { Tabs, TabsIndicator, TabsList, TabsPanel, TabsTab } from '@ui-sdk/solid/tabs';
import {
  Toast,
  ToastDescription,
  ToastRegion,
  ToastTitle,
  toast,
} from '@ui-sdk/solid/toast';
import { Tooltip, TooltipContent, TooltipTrigger } from '@ui-sdk/solid/tooltip';
import {
  Tree,
  TreeGroup,
  TreeItem,
  TreeItemIndicator,
  TreeItemLabel,
} from '@ui-sdk/solid/tree';

interface FileNode {
  readonly path: string;
  readonly name: string;
  readonly children?: readonly FileNode[];
}

const files: readonly FileNode[] = [
  {
    path: 'src',
    name: 'src',
    children: [
      {
        path: 'src/components',
        name: 'components',
        children: [
          { path: 'src/components/Button.tsx', name: 'Button.tsx' },
          { path: 'src/components/Card.tsx', name: 'Card.tsx' },
        ],
      },
      {
        path: 'src/routes',
        name: 'routes',
        children: [
          { path: 'src/routes/index.tsx', name: 'index.tsx' },
          { path: 'src/routes/users.tsx', name: 'users.tsx' },
        ],
      },
      { path: 'src/App.tsx', name: 'App.tsx' },
    ],
  },
  { path: 'public', name: 'public', children: [{ path: 'public/favicon.ico', name: 'favicon.ico' }] },
  { path: 'package.json', name: 'package.json' },
  { path: 'vite.config.ts', name: 'vite.config.ts' },
];

const fruits = ['Apple', 'Banana', 'Cherry', 'Grape', 'Mango', 'Orange', 'Peach', 'Pear'];

function FileTreeItem(props: { readonly node: FileNode }) {
  return (
    <TreeItem value={props.node.path} branch={props.node.children !== undefined}>
      <TreeItemLabel>
        <Show when={props.node.children} fallback={<FileIcon />}>
          <TreeItemIndicator>
            <ChevronRightIcon />
          </TreeItemIndicator>
          <span data-name="tree-folder-icon">
            <FolderIcon data-name="closed" />
            <FolderOpenIcon data-name="open" />
          </span>
        </Show>
        <span>{props.node.name}</span>
      </TreeItemLabel>
      <Show when={props.node.children}>
        {(children) => (
          <TreeGroup>
            <For each={children()}>{(child) => <FileTreeItem node={child} />}</For>
          </TreeGroup>
        )}
      </Show>
    </TreeItem>
  );
}

function Card(
  props: ParentProps<{ readonly title: string; readonly description: string; readonly class?: string }>,
) {
  return (
    <section class={['card', props.class]}>
      <div class="card-header">
        <h2>{props.title}</h2>
        <p>{props.description}</p>
      </div>
      <div class="card-body">{props.children}</div>
    </section>
  );
}

export default function Showcase() {
  const [progress, setProgress] = createSignal(40);

  return (
    <div class="showcase">
      <header class="showcase-header">
        <h1>Components</h1>
        <p>ui-sdk components themed to look like shadcn/ui. Everything here is interactive.</p>
      </header>

      <div class="showcase-grid">
        <Card title="Tree" description="Expand folders with the arrow keys or a click." class="tall">
          <Tree aria-label="Project files" defaultExpanded={['src', 'src/components']}>
            <For each={files}>{(node) => <FileTreeItem node={node} />}</For>
          </Tree>
        </Card>

        <Card
          title="Async Tree"
          description="Folders load on first open and page in as you scroll an endless root. Only rows near the viewport render."
          class="tall"
        >
          <AsyncVirtualTree />
        </Card>

        <Card
          title="Terminal shell"
          description="A pretend shell that runs in the page, through the same transport a server takes. Type help and press Enter, or restart it from the header."
          class="wide"
        >
          <TerminalShell contentStyle={{ height: '18rem' }} transport={createPretendTransport()} />
        </Card>

        <Card
          title="System shell"
          description="A real shell on this machine. The desktop app runs it in its main process. On the web it goes through server functions, off unless the server was started with SHELL_DEMO=1, because anyone who can reach the server gets that shell."
          class="wide"
        >
          <SystemShell />
        </Card>

        <Card title="Calendar" description="Pick a day from the month grid." class="tall">
          <Calendar>
            <div class="calendar-nav">
              <CalendarPrevious aria-label="Previous month">
                <svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="m15 18-6-6 6-6" />
                </svg>
              </CalendarPrevious>
              <CalendarHeading />
              <CalendarNext aria-label="Next month">
                <svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="m9 18 6-6-6-6" />
                </svg>
              </CalendarNext>
            </div>
            <CalendarGrid>
              <CalendarWeekdays>{(index) => <CalendarWeekday index={index} />}</CalendarWeekdays>
              <CalendarWeeks>{(cell) => <CalendarDay value={cell.date} />}</CalendarWeeks>
            </CalendarGrid>
          </Calendar>
        </Card>

        <Card title="Date picker" description="Type a date or open the calendar.">
          <DatePicker>
            <DatePickerInput aria-label="Due date" />
            <DatePickerTrigger aria-label="Choose date" />
            <DatePickerHint />
            <DatePickerContent />
          </DatePicker>
        </Card>

        <Card title="Buttons, menu and popups" description="Triggers for menus, popovers, dialogs and toasts.">
          <div class="row">
            <Button data-variant="solid" onClick={() => toast('Saved', { description: 'Your changes were saved.' })}>
              Show toast
            </Button>
            <Menu
              onAction={(value) => {
                toast(`Menu: ${String(value)}`);
              }}
            >
              <MenuTrigger>Actions</MenuTrigger>
              <MenuContent>
                <MenuItem value="rename">Rename</MenuItem>
                <MenuItem value="duplicate">Duplicate</MenuItem>
                <MenuItem value="archive">Archive</MenuItem>
              </MenuContent>
            </Menu>
            <Tooltip>
              <TooltipTrigger>Hover me</TooltipTrigger>
              <TooltipContent>A tooltip with a short hint</TooltipContent>
            </Tooltip>
            <Popover>
              <PopoverTrigger>Share</PopoverTrigger>
              <PopoverContent>
                <PopoverTitle>Share this document</PopoverTitle>
                <PopoverDescription>Anyone with the link can view it.</PopoverDescription>
                <PopoverClose>Done</PopoverClose>
              </PopoverContent>
            </Popover>
            <Dialog>
              <DialogTrigger>Open dialog</DialogTrigger>
              <DialogBackdrop />
              <DialogContent>
                <DialogTitle>Project details</DialogTitle>
                <DialogDescription>Focus is trapped here until you close the dialog.</DialogDescription>
                <DialogClose>Close</DialogClose>
              </DialogContent>
            </Dialog>
          </div>
        </Card>

        <Card title="Select and combobox" description="Choose from a list, or search one.">
          <Select placeholder="Select a role">
            <SelectLabel>Role</SelectLabel>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="viewer">Viewer</SelectItem>
              <SelectItem value="editor">Editor</SelectItem>
              <SelectItem value="admin">Admin</SelectItem>
            </SelectContent>
          </Select>
          <Combobox>
            <ComboboxLabel>Fruit</ComboboxLabel>
            <ComboboxInput placeholder="Search fruits..." />
            <ComboboxContent>
              <ComboboxList>
                <For each={fruits}>
                  {(fruit) => <ComboboxItem value={fruit.toLowerCase()}>{fruit}</ComboboxItem>}
                </For>
              </ComboboxList>
            </ComboboxContent>
          </Combobox>
        </Card>

        <Card title="Toggles" description="Switches, checkboxes, radios and segments.">
          <label class="inline">
            <Switch defaultChecked>
              <SwitchThumb />
            </Switch>
            Notifications
          </label>
          <label class="inline">
            <Checkbox>
              <CheckboxIndicator />
            </Checkbox>
            Accept terms
          </label>
          <RadioGroup aria-label="Shipping speed" defaultValue="standard">
            <label class="inline">
              <Radio value="standard">
                <RadioIndicator />
              </Radio>
              Standard
            </label>
            <label class="inline">
              <Radio value="express">
                <RadioIndicator />
              </Radio>
              Express
            </label>
          </RadioGroup>
          <SegmentedControl aria-label="View" defaultValue="list">
            <SegmentedControlIndicator />
            <SegmentedControlItem value="list">List</SegmentedControlItem>
            <SegmentedControlItem value="grid">Grid</SegmentedControlItem>
            <SegmentedControlItem value="board">Board</SegmentedControlItem>
          </SegmentedControl>
        </Card>

        <Card title="Slider, rating and progress" description="Drag the slider to move the progress bar.">
          <Slider
            defaultValue={40}
            onValueChange={(value) => {
              setProgress(value as number);
            }}
          >
            <SliderValue />
            <SliderControl>
              <SliderTrack>
                <SliderIndicator />
                <SliderThumb aria-label="Progress" />
              </SliderTrack>
            </SliderControl>
          </Slider>
          <Progress value={progress()}>
            <ProgressLabel>Upload</ProgressLabel>
            <ProgressValue />
            <ProgressTrack>
              <ProgressIndicator />
            </ProgressTrack>
          </Progress>
          <Rating aria-label="Rating" defaultValue={3}>
            <RatingItem />
          </Rating>
        </Card>

        <Card title="Color picker" description="Drag across the area or type a hex value.">
          <ColorPicker aria-label="Brand color" defaultValue="#0ea5e9">
            <ColorPickerArea>
              <ColorPickerAreaThumb />
            </ColorPickerArea>
            <ColorPickerSlider channel="hue">
              <ColorPickerSliderThumb />
            </ColorPickerSlider>
            <ColorPickerInput aria-label="Hex" />
          </ColorPicker>
        </Card>

        <Card title="Tabs" description="Switch between panels.">
          <Tabs defaultValue="account">
            <TabsList aria-label="Settings">
              <TabsTab value="account">Account</TabsTab>
              <TabsTab value="password">Password</TabsTab>
              <TabsTab value="billing">Billing</TabsTab>
              <TabsIndicator />
            </TabsList>
            <TabsPanel value="account">Manage your profile and preferences.</TabsPanel>
            <TabsPanel value="password">Choose a new password.</TabsPanel>
            <TabsPanel value="billing">Update your plan and payment method.</TabsPanel>
          </Tabs>
        </Card>

        <Card title="Accordion" description="Show and hide sections.">
          <Accordion>
            <AccordionItem value="shipping">
              <AccordionHeader>
                <AccordionTrigger>Shipping</AccordionTrigger>
              </AccordionHeader>
              <AccordionPanel>Orders arrive in five to seven days.</AccordionPanel>
            </AccordionItem>
            <AccordionItem value="returns">
              <AccordionHeader>
                <AccordionTrigger>Returns</AccordionTrigger>
              </AccordionHeader>
              <AccordionPanel>Return anything within 30 days.</AccordionPanel>
            </AccordionItem>
            <AccordionItem value="support">
              <AccordionHeader>
                <AccordionTrigger>Support</AccordionTrigger>
              </AccordionHeader>
              <AccordionPanel>Email us any time; we reply within a day.</AccordionPanel>
            </AccordionItem>
          </Accordion>
        </Card>
      </div>

      <ToastRegion>
        {() => (
          <Toast>
            <ToastTitle />
            <ToastDescription />
          </Toast>
        )}
      </ToastRegion>
    </div>
  );
}
