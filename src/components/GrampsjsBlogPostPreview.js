import './GrampsjsImg.js'
import {blogCoverHandle} from '../blogCover.js'
import {blogPublicationTimestamp} from '../blogPublication.js'
import {isMarkdownNote, markdownPreview} from '../blogMarkdown.js'
import {html, css, LitElement} from 'lit'
import {sharedStyles} from '../SharedStyles.js'

import './GrampsjsNoteContent.js'
import {GrampsjsAppStateMixin} from '../mixins/GrampsjsAppStateMixin.js'
import {IMAGE_PLACEHOLDER} from '../inlineImages.js'
import {formatBlogPostDate} from '../blog.js'

// The date of a post: its date attribute, else the first publication date
// the server stores, else its last change
const postDate = (source, lang) =>
  formatBlogPostDate(
    {...source, change: blogPublicationTimestamp(source) ?? source.change},
    lang
  )

export class GrampsjsBlogPostPreview extends GrampsjsAppStateMixin(LitElement) {
  static get styles() {
    return [
      sharedStyles,
      css`
        h3 {
          font-family: var(--grampsjs-heading-font-family);
          font-size: 20px;
          margin-bottom: 8px;
          font-weight: var(--grampsjs-font-weight-heading);
          margin-top: 0;
          line-height: 1.3em;
          color: var(--grampsjs-body-font-color);
        }

        #image {
          width: 170px;
          flex-shrink: 0;
          text-align: right;
        }

        #note {
          flex-grow: 1;
          font-size: 17px;
          font-weight: var(--grampsjs-font-weight-body);
          color: var(--grampsjs-body-font-color);
          line-height: 1.45em;
        }

        #date {
          color: var(--grampsjs-text-secondary-color);
          font-size: 14px;
          letter-spacing: 0.02em;
          margin: 12px 0 0 0;
          font-weight: var(--grampsjs-font-weight-body);
        }

        .clear {
          clear: both;
        }

        #content {
          display: flex;
          gap: 16px;
        }

        @media (max-width: 500px) {
          #image {
            display: none;
          }
        }
      `,
    ]
  }

  static get properties() {
    return {
      data: {type: Object},
    }
  }

  constructor() {
    super()
    this.data = {}
  }

  render() {
    if (Object.keys(this.data).length === 0) {
      return html``
    }
    return html`
      <div class="blog-preview">
        <h3>${this.data.title}</h3>
        <div id="content">
          <div id="note">${this.getPreviewText()}</div>
          ${blogCoverHandle(this.data)
            ? html`<div id="image">
                <grampsjs-img
                  handle=${blogCoverHandle(this.data)}
                  size="200"
                  displayHeight="150"
                  square
                ></grampsjs-img>
              </div>`
            : ''}
        </div>
        <div class="clear"></div>
        <div id="date">${postDate(this.data, this.appState.i18n.lang)}</div>
      </div>
    `
  }

  getPreviewText() {
    const note = this.data?.extended?.notes[0]
    const all = isMarkdownNote(note)
      ? markdownPreview(note.text.string)
      : note?.text?.string?.replaceAll(IMAGE_PLACEHOLDER, '')
    if (!all) {
      return ''
    }
    const re = /[\s\S]{250}[^\s]{0,50}\s?/g
    const match = all.match(re)
    if (match === null) {
      return all
    }
    return `${match[0]} ...`
  }
}

window.customElements.define(
  'grampsjs-blog-post-preview',
  GrampsjsBlogPostPreview
)
